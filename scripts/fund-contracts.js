const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  console.log("Funding contracts from:", deployer.address);

  // Contract addresses
  const REACTIVE_CONTRACT = "0xBe702231908AB2dbFc156e18Bab6c57285883694";
  const FEED_UPDATER = "0x3e9170473877feC0956Aee02cC6aE5Ba045fAaBE";

  const network = hre.network.name;
  console.log("Network:", network);

  if (network === "lasna" || network === "reactive") {
    console.log("\n=== Funding Reactive Contract ===");
    console.log("Sending 0.1 REACT to:", REACTIVE_CONTRACT);
    
    const tx = await deployer.sendTransaction({
      to: REACTIVE_CONTRACT,
      value: hre.ethers.parseEther("0.1")
    });
    
    console.log("Transaction hash:", tx.hash);
    await tx.wait();
    console.log("✅ Reactive contract funded!");

    // Check balance
    const balance = await hre.ethers.provider.getBalance(REACTIVE_CONTRACT);
    console.log("Contract balance:", hre.ethers.formatEther(balance), "REACT");

    // Cover debt
    console.log("\n=== Covering Debt ===");
    const oracle = await hre.ethers.getContractAt("ChainlinkReactiveOracle", REACTIVE_CONTRACT);
    const coverTx = await oracle.coverDebt();
    console.log("Transaction hash:", coverTx.hash);
    await coverTx.wait();
    console.log("✅ Debt covered!");

  } else if (network === "sepolia") {
    console.log("\n=== Funding FeedUpdater via Callback Proxy ===");
    console.log("Using depositTo() to fund:", FEED_UPDATER);
    
    // Sepolia Callback Proxy address
    const CALLBACK_PROXY = "0xc9f36411C9897e7F959D99ffca2a0Ba7ee0D7bDA";
    
    // Call depositTo() on callback proxy
    const callbackProxy = await hre.ethers.getContractAt(
      ["function depositTo(address) external payable", "function reserves(address) external view returns (uint256)"],
      CALLBACK_PROXY
    );
    
    const tx = await callbackProxy.depositTo(FEED_UPDATER, {
      value: hre.ethers.parseEther("0.1")
    });
    
    console.log("Transaction hash:", tx.hash);
    await tx.wait();
    console.log("✅ FeedUpdater funded via Callback Proxy!");

    // Check reserves
    const reserves = await callbackProxy.reserves(FEED_UPDATER);
    console.log("Contract reserves:", hre.ethers.formatEther(reserves), "ETH");

  } else {
    console.log("Unknown network. Use --network lasna or --network sepolia");
  }

  console.log("\n=== Summary ===");
  console.log("Reactive Contract:", REACTIVE_CONTRACT);
  console.log("FeedUpdater:", FEED_UPDATER);
  console.log("\nNext: Check your RVM on Reactscan");
  console.log("https://lasna.reactscan.net/rvm/" + deployer.address);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
