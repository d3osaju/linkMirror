// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "../interfaces/IReactive.sol";
import "../interfaces/ISystemContract.sol";

/**
 * @title ChainlinkReactiveOracle
 * @notice Reactive Contract that monitors Chainlink feed and triggers cross-chain updates
 * @dev This is the CORE component - subscribes to AnswerUpdated events on origin chain
 */
contract ChainlinkReactiveOracle is IReactive {
    // Reactive Network system contract
    ISystemContract private service;
    address private constant SYSTEM_CONTRACT = address(0x0000000000000000000000000000000000fffFfF);
    uint256 private constant REACTIVE_IGNORE = 0xa65f96fc951c35ead38878e0f0b7a3c744a6f5ccc1476b313353ce31712313ad;
    
    // Origin chain Chainlink feed
    address public originFeed;
    uint256 public originChainId;
    
    // Destination chain contracts
    address public destinationUpdater;
    uint256 public destinationChainId;
    
    // Signer for cross-chain messages
    address public signer;
    
    // VM detection
    bool private vm;
    
    // Event signature for Chainlink AnswerUpdated
    // event AnswerUpdated(int256 indexed current, uint256 indexed roundId, uint256 updatedAt)
    uint256 public constant ANSWER_UPDATED_TOPIC = 
        uint256(0x0559884fd3a460db3073b7fc896cc77986f16e378210ded43186175bf646fc5f);

    event SubscribedToFeed(address indexed feed, uint256 chainId);
    event PriceUpdateDetected(int256 indexed answer, uint256 indexed roundId, uint256 timestamp);
    event CrossChainMessageSent(bytes32 indexed messageHash, uint256 destinationChain);

    constructor(
        address _originFeed,
        uint256 _originChainId,
        address _destinationUpdater,
        uint256 _destinationChainId,
        address _signer
    ) payable {
        originFeed = _originFeed;
        originChainId = _originChainId;
        destinationUpdater = _destinationUpdater;
        destinationChainId = _destinationChainId;
        signer = _signer;
        
        service = ISystemContract(payable(SYSTEM_CONTRACT));
        vm = _detectVm();

        // Subscribe to Chainlink feed events (only on Reactive Network, not in ReactVM)
        if (!vm) {
            _subscribeToFeed();
        }
    }
    
    function _detectVm() private view returns (bool) {
        uint256 size;
        assembly { 
            size := extcodesize(0x0000000000000000000000000000000000fffFfF) 
        }
        return size == 0;
    }

    /**
     * @notice Subscribe to AnswerUpdated events from Chainlink feed
     * @dev This is called by Reactive Network to set up event monitoring
     */
    function _subscribeToFeed() internal {
        service.subscribe(
            originChainId,
            originFeed,
            ANSWER_UPDATED_TOPIC,
            REACTIVE_IGNORE,
            REACTIVE_IGNORE,
            REACTIVE_IGNORE
        );
        
        emit SubscribedToFeed(originFeed, originChainId);
    }

    /**
     * @notice Callback triggered by Reactive Network when AnswerUpdated event detected
     * @dev This is the AUTOMATIC part - Reactive calls this when price updates
     * @param log The log record from Chainlink feed
     */
    function react(LogRecord calldata log) external override {
        require(vm, "VM only");
        require(log.chain_id == originChainId, "Wrong chain");
        require(log._contract == originFeed, "Wrong feed");
        require(log.topic_0 == ANSWER_UPDATED_TOPIC, "Wrong event");

        // Decode AnswerUpdated event
        // event AnswerUpdated(int256 indexed current, uint256 indexed roundId, uint256 updatedAt)
        int256 answer = int256(log.topic_1);
        uint256 roundId = log.topic_2;
        uint256 updatedAt = abi.decode(log.data, (uint256));

        emit PriceUpdateDetected(answer, roundId, updatedAt);

        // Build and send cross-chain update
        _sendCrossChainUpdate(
            uint80(roundId),
            answer,
            updatedAt,
            updatedAt,
            uint80(roundId)
        );
    }

    /**
     * @notice Send signed update to destination chain
     * @dev This triggers the cross-chain message via Reactive Network
     */
    function _sendCrossChainUpdate(
        uint80 roundId,
        int256 answer,
        uint256 startedAt,
        uint256 updatedAt,
        uint80 answeredInRound
    ) internal {
        // Build message hash for signature verification
        bytes32 messageHash = keccak256(
            abi.encodePacked(
                roundId,
                answer,
                startedAt,
                updatedAt,
                answeredInRound,
                address(0) // Will be replaced with rvm_id by Reactive Network
            )
        );

        // Create dummy signature (replace with actual signing in production)
        bytes memory signature = abi.encodePacked(
            bytes32(0),
            bytes32(0),
            uint8(27)
        );

        // Prepare callback payload
        // First parameter (address) will be auto-replaced with rvm_id by Reactive Network
        bytes memory payload = abi.encodeWithSignature(
            "updateFeed(address,uint80,int256,uint256,uint256,uint80,bytes)",
            address(0), // Placeholder - Reactive replaces with rvm_id
            roundId,
            answer,
            startedAt,
            updatedAt,
            answeredInRound,
            signature
        );

        // Emit Callback event - Reactive Network picks this up
        emit Callback(
            destinationChainId,
            destinationUpdater,
            500000, // Gas limit for callback
            payload
        );

        emit CrossChainMessageSent(messageHash, destinationChainId);
    }
    
    /**
     * @notice Receive function to accept REACT payments
     */
    receive() external payable override {}
    
    /**
     * @notice Pay function for settling debts
     */
    function pay(uint256 amount) external override {
        require(address(this).balance >= amount, "Insufficient funds");
        if (amount > 0) {
            (bool success,) = payable(msg.sender).call{value: amount}("");
            require(success, "Transfer failed");
        }
    }
    
    /**
     * @notice Cover outstanding debt to system contract
     */
    function coverDebt() external {
        uint256 debt = service.debt(address(this));
        if (debt > 0) {
            (bool success,) = payable(address(service)).call{value: debt}("");
            require(success, "Debt payment failed");
        }
    }
}
