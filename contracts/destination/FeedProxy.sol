// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "../interfaces/IChainlinkAggregator.sol";

/**
 * @title FeedProxy
 * @notice Chainlink-compatible price feed storage on destination chain
 * @dev Exposes latestRoundData() exactly like native Chainlink feeds
 */
contract FeedProxy is IChainlinkAggregator {
    struct RoundData {
        uint80 roundId;
        int256 answer;
        uint256 startedAt;
        uint256 updatedAt;
        uint80 answeredInRound;
    }

    address public updater;
    uint8 public immutable override decimals;
    string public override description;
    
    RoundData private latestRound;

    event RoundUpdated(
        uint80 indexed roundId,
        int256 answer,
        uint256 updatedAt
    );

    modifier onlyUpdater() {
        require(msg.sender == updater, "Only updater");
        _;
    }

    constructor(
        uint8 _decimals,
        string memory _description,
        address _updater
    ) {
        decimals = _decimals;
        description = _description;
        updater = _updater;
    }

    function updateRound(
        uint80 roundId,
        int256 answer,
        uint256 startedAt,
        uint256 updatedAt,
        uint80 answeredInRound
    ) external onlyUpdater {
        require(roundId > latestRound.roundId, "Round too old");
        require(answer > 0, "Invalid answer");
        require(updatedAt > 0, "Invalid timestamp");

        latestRound = RoundData({
            roundId: roundId,
            answer: answer,
            startedAt: startedAt,
            updatedAt: updatedAt,
            answeredInRound: answeredInRound
        });

        emit RoundUpdated(roundId, answer, updatedAt);
    }

    function latestRoundData()
        external
        view
        override
        returns (
            uint80 roundId,
            int256 answer,
            uint256 startedAt,
            uint256 updatedAt,
            uint80 answeredInRound
        )
    {
        RoundData memory round = latestRound;
        return (
            round.roundId,
            round.answer,
            round.startedAt,
            round.updatedAt,
            round.answeredInRound
        );
    }

    function setUpdater(address _updater) external onlyUpdater {
        updater = _updater;
    }
}
