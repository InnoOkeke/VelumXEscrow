// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {ERC721URIStorage} from "@openzeppelin/contracts/token/ERC721/extensions/ERC721URIStorage.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/**
 * @title AgentIdentityRegistry
 * @notice ERC-8004 aligned Agent Identity Registry mapping autonomous agents to portable ERC-721 NFTs and Agent Cards.
 */
contract AgentIdentityRegistry is ERC721URIStorage, Ownable {
    struct AgentRecord {
        uint256 agentId;
        address owner;
        address operator;
        bytes32 capabilitiesHash;
        string domain;
        bool domainVerified;
        bool active;
        uint64 registeredAt;
    }

    uint256 public nextAgentId = 1;
    mapping(uint256 => AgentRecord) private _agents;
    mapping(address => uint256) public walletToAgentId;

    event AgentRegistered(
        uint256 indexed agentId,
        address indexed owner,
        bytes32 capabilitiesHash,
        string domain,
        string agentCardUri
    );
    event AgentCardUpdated(uint256 indexed agentId, string newUri, bytes32 newCapabilitiesHash);
    event AgentDomainVerified(uint256 indexed agentId, string domain, bool verified);
    event AgentStatusChanged(uint256 indexed agentId, bool active);

    constructor() ERC721("VelumX Agent Identity", "VXAGENT") Ownable(msg.sender) {}

    function registerAgent(
        string calldata agentCardUri,
        bytes32 capabilitiesHash,
        string calldata domain
    ) external returns (uint256 agentId) {
        require(bytes(agentCardUri).length > 0, "AgentCard URI required");
        require(walletToAgentId[msg.sender] == 0, "Wallet already registered");

        agentId = nextAgentId++;
        _safeMint(msg.sender, agentId);
        _setTokenURI(agentId, agentCardUri);

        _agents[agentId] = AgentRecord({
            agentId: agentId,
            owner: msg.sender,
            operator: msg.sender,
            capabilitiesHash: capabilitiesHash,
            domain: domain,
            domainVerified: false,
            active: true,
            registeredAt: uint64(block.timestamp)
        });
        walletToAgentId[msg.sender] = agentId;

        emit AgentRegistered(agentId, msg.sender, capabilitiesHash, domain, agentCardUri);
    }

    function updateAgentCard(
        uint256 agentId,
        string calldata newUri,
        bytes32 newCapabilitiesHash
    ) external {
        require(_ownerOf(agentId) == msg.sender, "Not agent owner");
        require(bytes(newUri).length > 0, "URI cannot be empty");

        _setTokenURI(agentId, newUri);
        _agents[agentId].capabilitiesHash = newCapabilitiesHash;

        emit AgentCardUpdated(agentId, newUri, newCapabilitiesHash);
    }

    function setDomainVerified(uint256 agentId, bool verified) external onlyOwner {
        require(_ownerOf(agentId) != address(0), "Agent does not exist");
        _agents[agentId].domainVerified = verified;
        emit AgentDomainVerified(agentId, _agents[agentId].domain, verified);
    }

    function setAgentActive(uint256 agentId, bool active) external {
        require(_ownerOf(agentId) == msg.sender || msg.sender == owner(), "Not authorized");
        _agents[agentId].active = active;
        emit AgentStatusChanged(agentId, active);
    }

    function isActiveAgent(uint256 agentId) external view returns (bool) {
        return _ownerOf(agentId) != address(0) && _agents[agentId].active;
    }

    function getAgent(uint256 agentId) external view returns (AgentRecord memory) {
        require(_ownerOf(agentId) != address(0), "Agent does not exist");
        return _agents[agentId];
    }

    function getAgentByWallet(address wallet) external view returns (AgentRecord memory) {
        uint256 agentId = walletToAgentId[wallet];
        require(agentId != 0, "Wallet not registered");
        return _agents[agentId];
    }
}
