// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./FeedProxy.sol";

/**
 * @title FeedUpdater
 * @notice Receives signed cross-chain messages and updates FeedProxy
 * @dev Verifies signatures and prevents replay attacks
 */
contract FeedUpdater {
    FeedProxy public immutable feedProxy;
    address public signer;
    mapping(bytes32 => bool) public processedMessages;

    event FeedUpdated(
        uint80 indexed roundId,
        int256 answer,
        uint256 timestamp,
        bytes32 messageHash
    );

    event SignerUpdated(address indexed oldSigner, address indexed newSigner);

    constructor(address _feedProxy, address _signer) {
        feedProxy = FeedProxy(_feedProxy);
        signer = _signer;
    }

    function updateFeed(
        address rvm_id,
        uint80 roundId,
        int256 answer,
        uint256 startedAt,
        uint256 updatedAt,
        uint80 answeredInRound,
        bytes memory signature
    ) external {
        // Build message hash (must match what reactive contract signed)
        bytes32 messageHash = keccak256(
            abi.encodePacked(
                roundId,
                answer,
                startedAt,
                updatedAt,
                answeredInRound,
                rvm_id
            )
        );

        // Prevent replay
        require(!processedMessages[messageHash], "Already processed");
        processedMessages[messageHash] = true;

        // Verify signature
        bytes32 ethSignedHash = keccak256(
            abi.encodePacked("\x19Ethereum Signed Message:\n32", messageHash)
        );
        address recovered = recoverSigner(ethSignedHash, signature);
        require(recovered == signer, "Invalid signature");

        // Update feed
        feedProxy.updateRound(
            roundId,
            answer,
            startedAt,
            updatedAt,
            answeredInRound
        );

        emit FeedUpdated(roundId, answer, updatedAt, messageHash);
    }

    function recoverSigner(bytes32 ethSignedHash, bytes memory signature)
        internal
        pure
        returns (address)
    {
        require(signature.length == 65, "Invalid signature length");

        bytes32 r;
        bytes32 s;
        uint8 v;

        assembly {
            r := mload(add(signature, 32))
            s := mload(add(signature, 64))
            v := byte(0, mload(add(signature, 96)))
        }

        if (v < 27) {
            v += 27;
        }

        require(v == 27 || v == 28, "Invalid signature v");

        return ecrecover(ethSignedHash, v, r, s);
    }

    function setSigner(address _signer) external {
        require(msg.sender == signer, "Only signer");
        emit SignerUpdated(signer, _signer);
        signer = _signer;
    }

    // Allow contract to receive ETH for callback gas payments
    receive() external payable {}
}
