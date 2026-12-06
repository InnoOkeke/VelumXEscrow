const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-toolbox/network-helpers");

const U = (n) => BigInt(n) * 10n ** 6n;
const SPEC = ethers.id("spec");
const DAY = 24 * 3600;

const MODE = { POT: 0, BUYER: 1, HYBRID: 2 };

async function fixture() {
  const [owner, buyer, seller, feeRecipient, arbiter, other] = await ethers.getSigners();
  const usdt = await (await ethers.getContractFactory("TestUSDT")).deploy();
  const identity = await (await ethers.getContractFactory("AgentIdentityRegistry")).deploy();
  const gate = await (await ethers.getContractFactory("TapeOutPoTGate")).deploy();
  const verification = await (await ethers.getContractFactory("VerificationRegistry")).deploy(await gate.getAddress());
  const reputation = await (await ethers.getContractFactory("ReputationRegistry")).deploy();
  const escrow = await (
    await ethers.getContractFactory("VelumXEscrow")
  ).deploy(
    await identity.getAddress(),
    await verification.getAddress(),
    await reputation.getAddress(),
    feeRecipient.address,
    arbiter.address
  );
  await reputation.setEscrowContract(await escrow.getAddress());
  await escrow.setTokenLimit(await usdt.getAddress(), U(100));
  await usdt.connect(buyer).faucet(U(1000));
  await usdt.connect(buyer).approve(await escrow.getAddress(), ethers.MaxUint256);
  return { owner, buyer, seller, feeRecipient, arbiter, other, usdt, escrow, verification };
}

async function open(f, { mode, amount = U(10), milestones = [], deadlineIn = 30 * DAY }) {
  const now = await time.latest();
  await f.escrow
    .connect(f.buyer)
    .createEscrow(f.seller.address, await f.usdt.getAddress(), amount, BigInt(now + deadlineIn), SPEC, 63, mode, 0, milestones);
  const id = (await f.escrow.nextEscrowId()) - 1n;
  await f.escrow.connect(f.buyer).fundEscrow(id);
  await f.escrow.connect(f.seller).acceptEscrow(id);
  return id;
}

const attest = (f, id, hash, mask = 63) =>
  f.verification.recordVerification(id, SPEC, hash, 63, mask, "test", "ipfs://evidence");

describe("Milestone verification and stuck-funds exits", function () {
  it("one verification pays out one milestone, not all of them", async function () {
    const f = await fixture();
    const id = await open(f, { mode: MODE.POT, amount: U(10), milestones: [U(4), U(6)] });
    const hashA = ethers.id("deliverable-A");
    const hashB = ethers.id("deliverable-B");

    await attest(f, id, hashA);
    await f.escrow.connect(f.other).releaseMilestone(id, 0, hashA); // anyone may trigger once verified
    await expect(f.escrow.connect(f.other).releaseMilestone(id, 1, hashA)).to.be.revertedWith("Verification already used");

    await attest(f, id, hashB);
    await f.escrow.connect(f.other).releaseMilestone(id, 1, hashB);
    expect((await f.escrow.getEscrow(id)).status).to.equal(4n); // RELEASED
    expect(await f.usdt.balanceOf(await f.escrow.getAddress())).to.equal(0n);
  });

  it("an unverified milestone cannot be released by a third party", async function () {
    const f = await fixture();
    const id = await open(f, { mode: MODE.POT, amount: U(10), milestones: [U(4), U(6)] });
    await expect(f.escrow.connect(f.other).releaseMilestone(id, 0, ethers.id("nothing"))).to.be.revertedWith(
      "Not authorized or PoT unverified"
    );
  });

  it("seller collects after the review window when the buyer is silent (approval modes)", async function () {
    const f = await fixture();
    const id = await open(f, { mode: MODE.HYBRID, amount: U(10) });
    await f.escrow.connect(f.seller).submitDeliverable(id, ethers.id("file"), "ipfs://file");

    await expect(f.escrow.connect(f.seller).claimAfterReviewWindow(id)).to.be.revertedWith("Review window open");
    await time.increase(7 * DAY + 60);
    await expect(f.escrow.connect(f.other).claimAfterReviewWindow(id)).to.be.revertedWith("Only seller");
    const before = await f.usdt.balanceOf(f.seller.address);
    await f.escrow.connect(f.seller).claimAfterReviewWindow(id);
    const fee = (U(10) * 75n) / 10000n;
    expect(await f.usdt.balanceOf(f.seller.address)).to.equal(before + U(10) - fee);
    expect((await f.escrow.getEscrow(id)).status).to.equal(4n);
  });

  it("the buyer can still dispute inside the review window, which blocks the seller's claim", async function () {
    const f = await fixture();
    const id = await open(f, { mode: MODE.BUYER, amount: U(10) });
    await f.escrow.connect(f.seller).submitDeliverable(id, ethers.id("file"), "ipfs://file");
    await f.escrow.connect(f.buyer).openDispute(id, "ipfs://why");
    await time.increase(8 * DAY);
    await expect(f.escrow.connect(f.seller).claimAfterReviewWindow(id)).to.be.revertedWith("Deliverable not submitted");
  });

  it("PoT-only mode: seller cannot auto-claim, buyer refunds after the window if verification never passed", async function () {
    const f = await fixture();
    const id = await open(f, { mode: MODE.POT, amount: U(10) });
    await f.escrow.connect(f.seller).submitDeliverable(id, ethers.id("file"), "ipfs://file");
    await time.increase(7 * DAY + 60);
    await expect(f.escrow.connect(f.seller).claimAfterReviewWindow(id)).to.be.revertedWith("Not available in PoT-only mode");

    const before = await f.usdt.balanceOf(f.buyer.address);
    await f.escrow.connect(f.buyer).refundUnverified(id);
    expect(await f.usdt.balanceOf(f.buyer.address)).to.equal(before + U(10));
    expect((await f.escrow.getEscrow(id)).status).to.equal(5n); // REFUNDED
  });

  it("buyer cannot refund early or after a passing verification", async function () {
    const f = await fixture();
    const id = await open(f, { mode: MODE.POT, amount: U(10) });
    const file = ethers.id("file");
    await f.escrow.connect(f.seller).submitDeliverable(id, file, "ipfs://file");
    await expect(f.escrow.connect(f.buyer).refundUnverified(id)).to.be.revertedWith("Review window open");
    await attest(f, id, file);
    await time.increase(7 * DAY + 60);
    await expect(f.escrow.connect(f.buyer).refundUnverified(id)).to.be.revertedWith("Verification passed");
    await f.escrow.releaseAfterVerification(id); // the seller is still paid
    expect((await f.escrow.getEscrow(id)).status).to.equal(4n);
  });
});
