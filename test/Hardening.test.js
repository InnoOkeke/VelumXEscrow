const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-toolbox/network-helpers");

const U = (n) => BigInt(n) * 10n ** 6n;
const ZERO = ethers.ZeroHash;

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

const create = async (f, amount = U(10), mask = 63, token) => {
  const now = await time.latest();
  await f.escrow
    .connect(f.buyer)
    .createEscrow(f.seller.address, token ?? (await f.usdt.getAddress()), amount, BigInt(now + 3600), ethers.id("spec"), mask, 2, 0, []);
  return await f.escrow.nextEscrowId() - 1n;
};

describe("VelumX Escrow launch hardening", function () {
  it("only allows allowlisted tokens and enforces the per-escrow cap", async function () {
    const f = await fixture();
    const now = await time.latest();
    const other = await (await ethers.getContractFactory("TestUSDT")).deploy();
    await expect(
      f.escrow.connect(f.buyer).createEscrow(f.seller.address, await other.getAddress(), U(1), BigInt(now + 3600), ZERO, 63, 0, 0, [])
    ).to.be.revertedWith("Token not allowed");
    await expect(
      f.escrow.connect(f.buyer).createEscrow(f.seller.address, await f.usdt.getAddress(), U(101), BigInt(now + 3600), ZERO, 63, 0, 0, [])
    ).to.be.revertedWith("Amount exceeds token limit");
    await expect(f.escrow.connect(f.other).setTokenLimit(await other.getAddress(), U(5))).to.be.reverted;
  });

  it("lets the buyer cancel before acceptance and refunds funded escrows in full", async function () {
    const f = await fixture();
    const id1 = await create(f);
    await f.escrow.connect(f.buyer).cancelEscrow(id1); // unfunded
    expect((await f.escrow.getEscrow(id1)).status).to.equal(5n); // REFUNDED

    const id2 = await create(f, U(20));
    const before = await f.usdt.balanceOf(f.buyer.address);
    await f.escrow.connect(f.buyer).fundEscrow(id2);
    await f.escrow.connect(f.buyer).cancelEscrow(id2);
    expect(await f.usdt.balanceOf(f.buyer.address)).to.equal(before);
    expect(await f.usdt.balanceOf(await f.escrow.getAddress())).to.equal(0n);

    const id3 = await create(f);
    await f.escrow.connect(f.buyer).fundEscrow(id3);
    await f.escrow.connect(f.seller).acceptEscrow(id3);
    await expect(f.escrow.connect(f.buyer).cancelEscrow(id3)).to.be.revertedWith("Cannot cancel after acceptance");
    await expect(f.escrow.connect(f.other).cancelEscrow(id3)).to.be.revertedWith("Only buyer can cancel");
  });

  it("rejects fee-on-transfer tokens", async function () {
    const f = await fixture();
    const lossy = await (await ethers.getContractFactory("MockLossyToken")).deploy();
    await lossy.mint(f.buyer.address, U(100));
    await lossy.connect(f.buyer).approve(await f.escrow.getAddress(), ethers.MaxUint256);
    await f.escrow.setTokenLimit(await lossy.getAddress(), U(100));
    const id = await create(f, U(10), 63, await lossy.getAddress());
    await expect(f.escrow.connect(f.buyer).fundEscrow(id)).to.be.revertedWith("Lossy token");
  });

  it("does not release on an attestation recorded with a weaker required mask", async function () {
    const f = await fixture();
    const id = await create(f, U(10), 63);
    await f.escrow.connect(f.buyer).fundEscrow(id);
    await f.escrow.connect(f.seller).acceptEscrow(id);
    const deliverable = ethers.id("file");
    await f.escrow.connect(f.seller).submitDeliverable(id, deliverable, "ipfs://x");
    // A verifier that "passes" the task by lowering the required mask to 0.
    await f.verification.recordVerification(id, ethers.id("spec"), deliverable, 0, 0, "weak", "ipfs://y");
    await expect(f.escrow.releaseAfterVerification(id)).to.be.revertedWith("Proof of Task verification failed or missing");
    // Wrong spec hash is also rejected.
    await f.verification.recordVerification(id, ethers.id("other-spec"), deliverable, 63, 63, "wrong-spec", "ipfs://z");
    await expect(f.escrow.releaseAfterVerification(id)).to.be.revertedWith("Proof of Task verification failed or missing");
    // The correct attestation releases.
    await f.verification.recordVerification(id, ethers.id("spec"), deliverable, 63, 63, "ok", "ipfs://ok");
    await f.escrow.releaseAfterVerification(id);
    expect((await f.escrow.getEscrow(id)).status).to.equal(4n); // RELEASED
  });

  it("uses two-step ownership", async function () {
    const f = await fixture();
    await f.escrow.transferOwnership(f.other.address);
    expect(await f.escrow.owner()).to.equal(f.owner.address);
    await f.escrow.connect(f.other).acceptOwnership();
    expect(await f.escrow.owner()).to.equal(f.other.address);
  });

  it("keeps funds exits open while paused", async function () {
    const f = await fixture();
    const id = await create(f);
    await f.escrow.connect(f.buyer).fundEscrow(id);
    await f.escrow.pause();
    await expect(create(f)).to.be.reverted;
    await f.escrow.connect(f.buyer).cancelEscrow(id);
    expect(await f.usdt.balanceOf(await f.escrow.getAddress())).to.equal(0n);
  });
});

describe("VelumX Escrow randomized invariants", function () {
  // Deterministic PRNG so failures reproduce.
  function rng(seed) {
    let s = seed >>> 0;
    return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  }

  it("escrow token balance always equals the sum of unreleased funds, across random action sequences", async function () {
    this.timeout(300000);
    const f = await fixture();
    const rand = rng(1234);
    const pick = (a) => a[Math.floor(rand() * a.length)];
    const escrowAddr = await f.escrow.getAddress();
    const live = new Set([0, 1, 2, 3, 6]); // CREATED excluded: unfunded holds nothing
    const held = new Set([1, 2, 3, 6]); // FUNDED, ACCEPTED, SUBMITTED, DISPUTED
    const ids = [];
    const deliverable = ethers.id("file");

    const invariant = async (label) => {
      let expected = 0n;
      let feesPlusPaid = 0n;
      for (const id of ids) {
        const e = await f.escrow.getEscrow(id);
        if (held.has(Number(e.status))) expected += e.totalAmount - e.releasedAmount;
        feesPlusPaid += 0n;
      }
      const bal = await f.usdt.balanceOf(escrowAddr);
      expect(bal, `after ${label}`).to.equal(expected);
    };

    for (let step = 0; step < 150; step++) {
      const action = Math.floor(rand() * 8);
      try {
        if (action === 0 || ids.length === 0) {
          const id = await create(f, U(1 + Math.floor(rand() * 50)));
          ids.push(id);
        } else {
          const id = pick(ids);
          const e = await f.escrow.getEscrow(id);
          const st = Number(e.status);
          if (action === 1 && st === 0) await f.escrow.connect(f.buyer).fundEscrow(id);
          else if (action === 2 && st === 1) await f.escrow.connect(f.seller).acceptEscrow(id);
          else if (action === 3 && st === 2) await f.escrow.connect(f.seller).submitDeliverable(id, deliverable, "ipfs://e");
          else if (action === 4 && st === 3) await f.escrow.connect(f.buyer).approveAndRelease(id);
          else if (action === 5 && (st === 1 || st === 0)) await f.escrow.connect(f.buyer).cancelEscrow(id);
          else if (action === 6 && (st === 2 || st === 3)) await f.escrow.connect(f.seller).openDispute(id, "ipfs://d");
          else if (action === 7 && st === 6) {
            const remaining = e.totalAmount - e.releasedAmount;
            await f.escrow.connect(f.arbiter).resolveDispute(id, (remaining * BigInt(Math.floor(rand() * 101))) / 100n, "ipfs://r");
          }
        }
      } catch (err) {
        // Rejected actions (wrong mode, wrong state) are expected; the invariant must still hold.
      }
      await invariant(`step ${step}`);
    }
    expect(ids.length).to.be.greaterThan(5);
  });
});

