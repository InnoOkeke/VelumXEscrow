const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-toolbox/network-helpers");

describe("VelumX Escrow — X Layer Escrow, TapeOut PoT Gate & ERC-8004 Reputation", function () {
  async function deployFixture() {
    const [deployer, buyer, seller, subSeller, feeRecipient, arbiter, outsider] =
      await ethers.getSigners();

    const TestUSDT = await ethers.getContractFactory("TestUSDT");
    const usdt = await TestUSDT.deploy();

    const AgentIdentityRegistry = await ethers.getContractFactory("AgentIdentityRegistry");
    const identity = await AgentIdentityRegistry.deploy();

    const TapeOutPoTGate = await ethers.getContractFactory("TapeOutPoTGate");
    const gate = await TapeOutPoTGate.deploy();

    const VerificationRegistry = await ethers.getContractFactory("VerificationRegistry");
    const verification = await VerificationRegistry.deploy(await gate.getAddress());

    const ReputationRegistry = await ethers.getContractFactory("ReputationRegistry");
    const reputation = await ReputationRegistry.deploy();

    const VelumXEscrow = await ethers.getContractFactory("VelumXEscrow");
    const escrow = await VelumXEscrow.deploy(
      await identity.getAddress(),
      await verification.getAddress(),
      await reputation.getAddress(),
      feeRecipient.address,
      arbiter.address
    );

    await reputation.setEscrowContract(await escrow.getAddress());
    await escrow.setTokenLimit(await usdt.getAddress(), 1_000n * 10n ** 6n);

    // Mint TestUSDT to buyer and seller (for sub-escrow)
    const usdtBuyer = usdt.connect(buyer);
    await usdtBuyer.faucet(1_000n * 10n ** 6n);
    const usdtSeller = usdt.connect(seller);
    await usdtSeller.faucet(500n * 10n ** 6n);

    // Register ERC-8004 Agent Identities
    await identity
      .connect(buyer)
      .registerAgent(
        "https://velumx.xyz/agents/atlas.json",
        ethers.keccak256(ethers.toUtf8Bytes("coordinator,procurement")),
        "atlas-agents.ai"
      );
    await identity
      .connect(seller)
      .registerAgent(
        "https://velumx.xyz/agents/nova.json",
        ethers.keccak256(ethers.toUtf8Bytes("data_task,leadgen")),
        "nova-data.ai"
      );

    return {
      deployer,
      buyer,
      seller,
      subSeller,
      feeRecipient,
      arbiter,
      outsider,
      usdt,
      identity,
      gate,
      verification,
      reputation,
      escrow,
    };
  }

  it("executes the full 2-agent happy path via TapeOutPoTGate and updates ERC-8004 reputation", async function () {
    const { buyer, seller, feeRecipient, usdt, verification, reputation, escrow } =
      await deployFixture();

    const amount = 20n * 10n ** 6n; // 20 USDT
    const now = await time.latest();
    const deadline = BigInt(now + 3600);
    const specHash = ethers.keccak256(ethers.toUtf8Bytes("leads:500,emailValidity:0.95"));
    const deliverableHash = ethers.keccak256(ethers.toUtf8Bytes('{"records":500,"valid":true}'));
    const requiredMask = 63; // bits 0..5

    await escrow
      .connect(buyer)
      .createEscrow(
        seller.address,
        await usdt.getAddress(),
        amount,
        deadline,
        specHash,
        requiredMask,
        0, // DETERMINISTIC_POT
        0,
        []
      );

    await usdt.connect(buyer).approve(await escrow.getAddress(), amount);
    await escrow.connect(buyer).fundEscrow(1);
    await escrow.connect(seller).acceptEscrow(1);
    await escrow
      .connect(seller)
      .submitDeliverable(1, deliverableHash, "tape://relay1.taperelay.com/pkg-001");

    await verification.recordVerification(
      1,
      specHash,
      deliverableHash,
      requiredMask,
      63,
      "DATA_TASK_DETERMINISTIC",
      "tape://relay1.taperelay.com/proof-001"
    );

    const sellerBefore = await usdt.balanceOf(seller.address);
    const feeBefore = await usdt.balanceOf(feeRecipient.address);

    await escrow.releaseAfterVerification(1);

    const expectedFee = (amount * 75n) / 10_000n; // 0.75% = 150000 (0.15 USDT)
    const expectedNet = amount - expectedFee;

    expect(await usdt.balanceOf(seller.address)).to.equal(sellerBefore + expectedNet);
    expect(await usdt.balanceOf(feeRecipient.address)).to.equal(feeBefore + expectedFee);

    const rep = await reputation.getReputation(2); // seller agentId = 2
    expect(rep.completedTasks).to.equal(1n);
    expect(rep.uniqueCounterparties).to.equal(1n);
    expect(rep.totalVolumeSettled).to.equal(amount);
  });

  it("blocks release when TapeOutPoTGate rejects a failed verification bitmask", async function () {
    const { buyer, seller, usdt, gate, verification, escrow } = await deployFixture();

    const amount = 20n * 10n ** 6n;
    const now = await time.latest();
    const deadline = BigInt(now + 3600);
    const specHash = ethers.keccak256(ethers.toUtf8Bytes("leads:500"));
    const deliverableHash = ethers.keccak256(ethers.toUtf8Bytes("bad-data"));
    const requiredMask = 63;
    const observedMaskMissingValidity = 63 ^ 4; // missing VALIDITY_MET bit (4)

    const [passed, failedMask] = await gate.evaluateConditionBitmask(
      requiredMask,
      observedMaskMissingValidity
    );
    expect(passed).to.equal(false);
    expect(failedMask).to.equal(4n);

    await escrow
      .connect(buyer)
      .createEscrow(
        seller.address,
        await usdt.getAddress(),
        amount,
        deadline,
        specHash,
        requiredMask,
        0,
        0,
        []
      );
    await usdt.connect(buyer).approve(await escrow.getAddress(), amount);
    await escrow.connect(buyer).fundEscrow(1);
    await escrow.connect(seller).acceptEscrow(1);
    await escrow
      .connect(seller)
      .submitDeliverable(1, deliverableHash, "tape://relay1.taperelay.com/bad-001");

    await verification.recordVerification(
      1,
      specHash,
      deliverableHash,
      requiredMask,
      observedMaskMissingValidity,
      "DATA_TASK_DETERMINISTIC",
      "tape://relay1.taperelay.com/bad-proof"
    );

    await expect(escrow.releaseAfterVerification(1)).to.be.revertedWith(
      "Proof of Task verification failed or missing"
    );
  });

  it("blocks self-dealing and direct Sybil writes to ReputationRegistry", async function () {
    const { buyer, outsider, usdt, reputation, escrow } = await deployFixture();
    const now = await time.latest();

    await expect(
      escrow
        .connect(buyer)
        .createEscrow(
          buyer.address,
          await usdt.getAddress(),
          10n * 10n ** 6n,
          BigInt(now + 3600),
          ethers.ZeroHash,
          63,
          0,
          0,
          []
        )
    ).to.be.revertedWith("Self-dealing blocked");

    await expect(
      reputation
        .connect(outsider)
        .recordOutcome(2, 1, buyer.address, 0, 1000n, "fake", ethers.ZeroHash)
    ).to.be.revertedWith("Only VelumXEscrow");
  });

  it("refunds buyer after missed deadline and increments seller failedTasks", async function () {
    const { buyer, seller, usdt, reputation, escrow } = await deployFixture();
    const amount = 50n * 10n ** 6n;
    const now = await time.latest();
    const deadline = BigInt(now + 1800);

    await escrow
      .connect(buyer)
      .createEscrow(
        seller.address,
        await usdt.getAddress(),
        amount,
        deadline,
        ethers.ZeroHash,
        63,
        0,
        0,
        []
      );
    await usdt.connect(buyer).approve(await escrow.getAddress(), amount);
    await escrow.connect(buyer).fundEscrow(1);
    await escrow.connect(seller).acceptEscrow(1);

    const buyerBefore = await usdt.balanceOf(buyer.address);
    await time.increaseTo(deadline + 10n);

    await escrow.connect(buyer).claimTimeoutRefund(1);
    expect(await usdt.balanceOf(buyer.address)).to.equal(buyerBefore + amount);

    const rep = await reputation.getReputation(2);
    expect(rep.failedTasks).to.equal(1n);
  });

  it("supports multi-stage milestone partial release and agent-to-agent sub-escrow", async function () {
    const { buyer, seller, subSeller, usdt, reputation, escrow } = await deployFixture();
    const m1 = 15n * 10n ** 6n;
    const m2 = 25n * 10n ** 6n;
    const total = m1 + m2;
    const now = await time.latest();
    const deadline = BigInt(now + 3600);

    await escrow
      .connect(buyer)
      .createEscrow(
        seller.address,
        await usdt.getAddress(),
        total,
        deadline,
        ethers.ZeroHash,
        63,
        2, // HYBRID
        0,
        [m1, m2]
      );
    await usdt.connect(buyer).approve(await escrow.getAddress(), total);
    await escrow.connect(buyer).fundEscrow(1);
    await escrow.connect(seller).acceptEscrow(1);

    // Seller creates a child sub-escrow delegating part of the work to subSeller
    const subAmount = 10n * 10n ** 6n;
    await escrow
      .connect(seller)
      .createEscrow(
        subSeller.address,
        await usdt.getAddress(),
        subAmount,
        deadline,
        ethers.ZeroHash,
        63,
        1,
        1, // parentEscrowId = 1
        []
      );
    const subEscrow = await escrow.getEscrow(2);
    expect(subEscrow.parentEscrowId).to.equal(1n);

    // Buyer releases milestone 0, then milestone 1
    const sellerBefore = await usdt.balanceOf(seller.address);
    await escrow
      .connect(buyer)
      .releaseMilestone(1, 0, ethers.keccak256(ethers.toUtf8Bytes("milestone-1")));
    await escrow
      .connect(buyer)
      .releaseMilestone(1, 1, ethers.keccak256(ethers.toUtf8Bytes("milestone-2")));

    const expectedFee1 = (m1 * 75n) / 10_000n;
    const expectedFee2 = (m2 * 75n) / 10_000n;
    expect(await usdt.balanceOf(seller.address)).to.equal(
      sellerBefore + (total - expectedFee1 - expectedFee2)
    );
    const rep = await reputation.getReputation(2);
    expect(rep.completedTasks).to.equal(1n);
  });

  it("handles disputes with arbiter split payout and updates dispute reputation", async function () {
    const { buyer, seller, arbiter, usdt, reputation, escrow } = await deployFixture();
    const amount = 100n * 10n ** 6n;
    const now = await time.latest();
    const deadline = BigInt(now + 3600);

    await escrow
      .connect(buyer)
      .createEscrow(
        seller.address,
        await usdt.getAddress(),
        amount,
        deadline,
        ethers.ZeroHash,
        63,
        1, // BUYER_APPROVAL
        0,
        []
      );
    await usdt.connect(buyer).approve(await escrow.getAddress(), amount);
    await escrow.connect(buyer).fundEscrow(1);
    await escrow.connect(seller).acceptEscrow(1);
    await escrow
      .connect(seller)
      .submitDeliverable(
        1,
        ethers.keccak256(ethers.toUtf8Bytes("partial-work")),
        "tape://relay1.taperelay.com/partial"
      );

    await escrow.connect(buyer).openDispute(1, "ipfs://dispute-reason-001");

    const buyerBefore = await usdt.balanceOf(buyer.address);
    const sellerBefore = await usdt.balanceOf(seller.address);

    // Arbiter splits 40 USDT to seller, 60 USDT refunded to buyer
    const sellerPayout = 40n * 10n ** 6n;
    const buyerRefund = 60n * 10n ** 6n;
    await escrow
      .connect(arbiter)
      .resolveDispute(1, sellerPayout, "ipfs://arbiter-ruling-001");

    const fee = (sellerPayout * 75n) / 10_000n;
    expect(await usdt.balanceOf(seller.address)).to.equal(sellerBefore + sellerPayout - fee);
    expect(await usdt.balanceOf(buyer.address)).to.equal(buyerBefore + buyerRefund);

    const rep = await reputation.getReputation(2);
    expect(rep.disputesLost).to.equal(1n);
  });

  describe("TapeOutPoTGate circuit adapter", function () {
    async function gateWithMock() {
      const Gate = await ethers.getContractFactory("TapeOutPoTGate");
      const gate = await Gate.deploy();
      const Mock = await ethers.getContractFactory("MockTapeOutProcessor");
      const mock = await Mock.deploy();
      await gate.setTapeOutCircuit(await mock.getAddress(), 4, true);
      return { gate, mock };
    }

    it("passes when all required checks are observed and the circuit returns 1", async function () {
      const { gate } = await gateWithMock();
      const [passed, failed] = await gate.evaluateConditionBitmask(0b111111, 0b111111);
      expect(passed).to.equal(true);
      expect(failed).to.equal(0n);
    });

    it("fails when a required check is missing (layer 1)", async function () {
      const { gate } = await gateWithMock();
      const [passed, failed] = await gate.evaluateConditionBitmask(0b000111, 0b000101);
      expect(passed).to.equal(false);
      expect(failed).to.equal(0b000010n);
    });

    it("a rejecting circuit can only make the gate stricter", async function () {
      const { gate, mock } = await gateWithMock();
      await mock.setForceReject(true);
      const [passed] = await gate.evaluateConditionBitmask(0b000001, 0b000001);
      expect(passed).to.equal(false);
    });

    it("rejects enabling a circuit without a processor", async function () {
      const Gate = await ethers.getContractFactory("TapeOutPoTGate");
      const gate = await Gate.deploy();
      await expect(gate.setTapeOutCircuit(ethers.ZeroAddress, 1, true)).to.be.revertedWith(
        "Processor required"
      );
    });
  });});
