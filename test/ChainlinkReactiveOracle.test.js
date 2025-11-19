const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("ChainlinkReactiveOracle", function () {
  let oracle;
  let feedProxy;
  let feedUpdater;
  let owner;
  let signer;

  const ORIGIN_FEED = "0x694AA1769357215DE4FAC081bf1f309aDC325306";
  const ORIGIN_CHAIN_ID = 11155111; // Sepolia
  const DESTINATION_CHAIN_ID = 11155111;
  const ANSWER_UPDATED_TOPIC = "0x0559884fd3a460db3073b7fc896cc77986f16e378210ded43186175bf646fc5f";

  beforeEach(async function () {
    [owner, signer] = await ethers.getSigners();

    // Deploy FeedProxy
    const FeedProxy = await ethers.getContractFactory("FeedProxy");
    feedProxy = await FeedProxy.deploy(8, "ETH / USD", owner.address);
    await feedProxy.waitForDeployment();

    // Deploy FeedUpdater
    const FeedUpdater = await ethers.getContractFactory("FeedUpdater");
    feedUpdater = await FeedUpdater.deploy(
      await feedProxy.getAddress(),
      signer.address
    );
    await feedUpdater.waitForDeployment();

    // Set FeedUpdater as updater
    await feedProxy.setUpdater(await feedUpdater.getAddress());
  });

  describe("Deployment", function () {
    it("Should deploy with correct parameters", async function () {
      const ChainlinkReactiveOracle = await ethers.getContractFactory("ChainlinkReactiveOracle");
      oracle = await ChainlinkReactiveOracle.deploy(
        ORIGIN_FEED,
        ORIGIN_CHAIN_ID,
        await feedUpdater.getAddress(),
        DESTINATION_CHAIN_ID,
        signer.address
      );
      await oracle.waitForDeployment();

      expect(await oracle.originFeed()).to.equal(ORIGIN_FEED);
      expect(await oracle.originChainId()).to.equal(ORIGIN_CHAIN_ID);
      expect(await oracle.destinationUpdater()).to.equal(await feedUpdater.getAddress());
      expect(await oracle.destinationChainId()).to.equal(DESTINATION_CHAIN_ID);
      expect(await oracle.signer()).to.equal(signer.address);
    });

    it("Should accept ETH on deployment", async function () {
      const ChainlinkReactiveOracle = await ethers.getContractFactory("ChainlinkReactiveOracle");
      oracle = await ChainlinkReactiveOracle.deploy(
        ORIGIN_FEED,
        ORIGIN_CHAIN_ID,
        await feedUpdater.getAddress(),
        DESTINATION_CHAIN_ID,
        signer.address,
        { value: ethers.parseEther("0.1") }
      );
      await oracle.waitForDeployment();

      const balance = await ethers.provider.getBalance(await oracle.getAddress());
      expect(balance).to.equal(ethers.parseEther("0.1"));
    });
  });

  describe("FeedProxy", function () {
    it("Should have correct decimals and description", async function () {
      expect(await feedProxy.decimals()).to.equal(8);
      expect(await feedProxy.description()).to.equal("ETH / USD");
    });

    it("Should only allow updater to update rounds", async function () {
      await expect(
        feedProxy.updateRound(1, 300000000000, 1000, 1000, 1)
      ).to.be.revertedWith("Only updater");
    });

    it("Should update round data correctly", async function () {
      const roundId = 1;
      const answer = 300000000000; // $3000.00 with 8 decimals
      const timestamp = Math.floor(Date.now() / 1000);

      await feedUpdater.connect(owner).updateFeed(
        owner.address, // rvm_id
        roundId,
        answer,
        timestamp,
        timestamp,
        roundId,
        ethers.hexlify(new Uint8Array(65)) // dummy signature
      );

      const latestRound = await feedProxy.latestRoundData();
      expect(latestRound[0]).to.equal(roundId); // roundId
      expect(latestRound[1]).to.equal(answer); // answer
      expect(latestRound[2]).to.equal(timestamp); // startedAt
      expect(latestRound[3]).to.equal(timestamp); // updatedAt
      expect(latestRound[4]).to.equal(roundId); // answeredInRound
    });

    it("Should reject old rounds", async function () {
      const timestamp = Math.floor(Date.now() / 1000);

      // Update with round 2
      await feedUpdater.connect(owner).updateFeed(
        owner.address,
        2,
        300000000000,
        timestamp,
        timestamp,
        2,
        ethers.hexlify(new Uint8Array(65))
      );

      // Try to update with round 1 (should fail)
      await expect(
        feedUpdater.connect(owner).updateFeed(
          owner.address,
          1,
          300000000000,
          timestamp,
          timestamp,
          1,
          ethers.hexlify(new Uint8Array(65))
        )
      ).to.be.reverted;
    });

    it("Should reject invalid answer", async function () {
      const timestamp = Math.floor(Date.now() / 1000);

      await expect(
        feedUpdater.connect(owner).updateFeed(
          owner.address,
          1,
          0, // Invalid answer
          timestamp,
          timestamp,
          1,
          ethers.hexlify(new Uint8Array(65))
        )
      ).to.be.reverted;
    });
  });

  describe("FeedUpdater", function () {
    it("Should prevent replay attacks", async function () {
      const timestamp = Math.floor(Date.now() / 1000);
      const signature = ethers.hexlify(new Uint8Array(65));

      // First update should succeed
      await feedUpdater.connect(owner).updateFeed(
        owner.address,
        1,
        300000000000,
        timestamp,
        timestamp,
        1,
        signature
      );

      // Second update with same data should fail
      await expect(
        feedUpdater.connect(owner).updateFeed(
          owner.address,
          1,
          300000000000,
          timestamp,
          timestamp,
          1,
          signature
        )
      ).to.be.revertedWith("Already processed");
    });

    it("Should accept ETH deposits", async function () {
      const initialBalance = await ethers.provider.getBalance(await feedUpdater.getAddress());
      
      await owner.sendTransaction({
        to: await feedUpdater.getAddress(),
        value: ethers.parseEther("0.1")
      });

      const finalBalance = await ethers.provider.getBalance(await feedUpdater.getAddress());
      expect(finalBalance - initialBalance).to.equal(ethers.parseEther("0.1"));
    });

    it("Should allow signer to update signer address", async function () {
      const [, , newSigner] = await ethers.getSigners();
      
      await feedUpdater.connect(signer).setSigner(newSigner.address);
      
      expect(await feedUpdater.signer()).to.equal(newSigner.address);
    });

    it("Should not allow non-signer to update signer address", async function () {
      const [, , newSigner] = await ethers.getSigners();
      
      await expect(
        feedUpdater.connect(owner).setSigner(newSigner.address)
      ).to.be.revertedWith("Only signer");
    });
  });

  describe("Integration", function () {
    it("Should mirror price from origin to destination", async function () {
      const roundId = 12345;
      const answer = 295000000000; // $2950.00
      const timestamp = Math.floor(Date.now() / 1000);

      // Simulate callback from Reactive Network
      await feedUpdater.connect(owner).updateFeed(
        owner.address,
        roundId,
        answer,
        timestamp,
        timestamp,
        roundId,
        ethers.hexlify(new Uint8Array(65))
      );

      // Verify price is readable from FeedProxy
      const latestRound = await feedProxy.latestRoundData();
      expect(latestRound[0]).to.equal(roundId);
      expect(latestRound[1]).to.equal(answer);
      expect(latestRound[3]).to.equal(timestamp);
    });

    it("Should handle multiple sequential updates", async function () {
      const baseTimestamp = Math.floor(Date.now() / 1000);

      // Update 1
      await feedUpdater.connect(owner).updateFeed(
        owner.address,
        1,
        300000000000,
        baseTimestamp,
        baseTimestamp,
        1,
        ethers.hexlify(new Uint8Array(65))
      );

      // Update 2
      await feedUpdater.connect(owner).updateFeed(
        owner.address,
        2,
        305000000000,
        baseTimestamp + 60,
        baseTimestamp + 60,
        2,
        ethers.hexlify(new Uint8Array(65))
      );

      // Update 3
      await feedUpdater.connect(owner).updateFeed(
        owner.address,
        3,
        310000000000,
        baseTimestamp + 120,
        baseTimestamp + 120,
        3,
        ethers.hexlify(new Uint8Array(65))
      );

      // Verify latest round
      const latestRound = await feedProxy.latestRoundData();
      expect(latestRound[0]).to.equal(3);
      expect(latestRound[1]).to.equal(310000000000);
    });
  });

  describe("Edge Cases", function () {
    it("Should handle maximum int256 price", async function () {
      const maxPrice = BigInt("57896044618658097711785492504343953926634992332820282019728792003956564819967");
      const timestamp = Math.floor(Date.now() / 1000);

      await feedUpdater.connect(owner).updateFeed(
        owner.address,
        1,
        maxPrice,
        timestamp,
        timestamp,
        1,
        ethers.hexlify(new Uint8Array(65))
      );

      const latestRound = await feedProxy.latestRoundData();
      expect(latestRound[1]).to.equal(maxPrice);
    });

    it("Should handle rapid updates", async function () {
      const timestamp = Math.floor(Date.now() / 1000);

      for (let i = 1; i <= 10; i++) {
        await feedUpdater.connect(owner).updateFeed(
          owner.address,
          i,
          300000000000 + i * 1000000000,
          timestamp + i,
          timestamp + i,
          i,
          ethers.hexlify(new Uint8Array(65))
        );
      }

      const latestRound = await feedProxy.latestRoundData();
      expect(latestRound[0]).to.equal(10);
    });
  });
});
