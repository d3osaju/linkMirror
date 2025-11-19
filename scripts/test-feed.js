const hre = require("hardhat");

async function main() {
  const feedProxyAddress = process.env.FEED_PROXY || "";
  const reactiveOracleAddress = process.env.REACTIVE_ORACLE || "";

  if (!feedProxyAddress) {
    console.log("Usage: FEED_PROXY=0x... node scripts/test-feed.js");
    process.exit(1);
  }

  console.log("\n=== Testing Chainlink Reactive Mirror ===\n");

  // Test FeedProxy
  console.log("1. Reading from FeedProxy...");
  const feedProxy = await hre.ethers.getContractAt("FeedProxy", feedProxyAddress);
  
  try {
    const [roundId, answer, startedAt, updatedAt, answeredInRound] = await feedProxy.latestRoundData();
    const decimals = await feedProxy.decimals();
    const description = await feedProxy.description();

    console.log("   Feed:", description);
    console.log("   Decimals:", decimals.toString());
    console.log("   Round ID:", roundId.toString());
    console.log("   Answer:", answer.toString());
    console.log("   Price:", (Number(answer) / Math.pow(10, Number(decimals))).toFixed(2));
    console.log("   Updated At:", new Date(Number(updatedAt) * 1000).toISOString());
    console.log("   ✅ FeedProxy working correctly\n");
  } catch (error) {
    console.log("   ⚠️  No data yet - waiting for first update");
    console.log("   Error:", error.message, "\n");
  }

  // Test Reactive Oracle (if provided)
  if (reactiveOracleAddress) {
    console.log("2. Checking Reactive Oracle...");
    const oracle = await hre.ethers.getContractAt("ChainlinkReactiveOracle", reactiveOracleAddress);
    
    const originFeed = await oracle.originFeed();
    const originChainId = await oracle.originChainId();
    const destinationUpdater = await oracle.destinationUpdater();
    const destinationChainId = await oracle.destinationChainId();

    console.log("   Origin Feed:", originFeed);
    console.log("   Origin Chain:", originChainId.toString());
    console.log("   Destination Updater:", destinationUpdater);
    console.log("   Destination Chain:", destinationChainId.toString());
    console.log("   ✅ Reactive Oracle configured\n");
  }

  console.log("3. Next Steps:");
  console.log("   - Wait for Chainlink price update on origin chain");
  console.log("   - Monitor Reactscan for reactive transactions");
  console.log("   - Check destination chain for callback transactions");
  console.log("   - Run this script again to see updated price\n");
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
