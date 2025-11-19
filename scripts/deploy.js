const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  console.log("Deploying with account:", deployer.address);

  const network = hre.network.name;
  console.log("Network:", network);

  if (network === "destination" || network === "sepolia" || network === "localhost") {
    // Deploy destination chain contracts
    console.log("\n=== Deploying Destination Chain Contracts ===");

    // Deploy FeedProxy
    const FeedProxy = await hre.ethers.getContractFactory("FeedProxy");
    const feedProxy = await FeedProxy.deploy(
      8, // decimals (ETH/USD typically uses 8)
      "ETH / USD",
      deployer.address // temporary updater, will be replaced
    );
    await feedProxy.waitForDeployment();
    console.log("FeedProxy deployed to:", await feedProxy.getAddress());

    // Deploy FeedUpdater
    const FeedUpdater = await hre.ethers.getContractFactory("FeedUpdater");
    const feedUpdater = await FeedUpdater.deploy(
      await feedProxy.getAddress(),
      deployer.address // signer address
    );
    await feedUpdater.waitForDeployment();
    console.log("FeedUpdater deployed to:", await feedUpdater.getAddress());

    // Set FeedUpdater as the updater in FeedProxy
    const tx = await feedProxy.setUpdater(await feedUpdater.getAddress());
    await tx.wait();
    console.log("FeedProxy updater set to FeedUpdater");

    console.log("\n=== Deployment Summary ===");
    console.log("FeedProxy:", await feedProxy.getAddress());
    console.log("FeedUpdater:", await feedUpdater.getAddress());
    console.log("Signer:", deployer.address);

  } else if (network === "reactive" || network === "lasna") {
    // Deploy Reactive Contract
    console.log("\n=== Deploying Reactive Contract ===");

    // Configuration
    const ORIGIN_FEED = process.env.ORIGIN_FEED || "0x694AA1769357215DE4FAC081bf1f309aDC325306"; // ETH/USD on Sepolia
    const ORIGIN_CHAIN_ID = process.env.ORIGIN_CHAIN_ID || 11155111; // Sepolia
    const DESTINATION_UPDATER = process.env.DESTINATION_UPDATER || "0x0000000000000000000000000000000000000000";
    const DESTINATION_CHAIN_ID = process.env.DESTINATION_CHAIN_ID || 11155111;
    const SIGNER = deployer.address;

    console.log("\nConfiguration:");
    console.log("Origin Feed:", ORIGIN_FEED);
    console.log("Origin Chain ID:", ORIGIN_CHAIN_ID);
    console.log("Destination Updater:", DESTINATION_UPDATER);
    console.log("Destination Chain ID:", DESTINATION_CHAIN_ID);
    console.log("Signer:", SIGNER);

    const ChainlinkReactiveOracle = await hre.ethers.getContractFactory("ChainlinkReactiveOracle");
    const oracle = await ChainlinkReactiveOracle.deploy(
      ORIGIN_FEED,
      ORIGIN_CHAIN_ID,
      DESTINATION_UPDATER,
      DESTINATION_CHAIN_ID,
      SIGNER,
      { value: hre.ethers.parseEther("0.01") } // Send 0.01 REACT with deployment
    );
    await oracle.waitForDeployment();
    console.log("\nChainlinkReactiveOracle deployed to:", await oracle.getAddress());

    console.log("\n=== Deployment Summary ===");
    console.log("Reactive Oracle:", await oracle.getAddress());
    console.log("Network:", network === "lasna" ? "Lasna Testnet" : "Reactive Mainnet");
    console.log("Origin Feed:", ORIGIN_FEED);
    console.log("Origin Chain:", ORIGIN_CHAIN_ID);
    console.log("Destination Updater:", DESTINATION_UPDATER);
    console.log("Destination Chain:", DESTINATION_CHAIN_ID);
    console.log("\n⚠️  IMPORTANT: Fund this contract with REACT tokens!");
    console.log("cast send", await oracle.getAddress(), "--rpc-url", network === "lasna" ? "https://lasna-rpc.rnk.dev/" : "https://mainnet-rpc.rnk.dev/", "--private-key $PRIVATE_KEY --value 0.1ether");

  } else {
    console.log("Unknown network. Use --network reactive, --network lasna, --network sepolia, or --network destination");
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
