// UNTESTED: written against the IDL but not yet run (needs `anchor build` + a local validator).
// Run with `anchor test` from this folder.
import * as anchor from "@anchor-lang/core";
import { Program } from "@anchor-lang/core";
import { Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram } from "@solana/web3.js";
import { assert } from "chai";
import { createHash, randomBytes } from "crypto";

describe("sentinel", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const program = anchor.workspace.sentinel as Program<any>;
  const id = () => Array.from(randomBytes(16));
  const sha = (s: string) => Array.from(createHash("sha256").update(s).digest());
  const pda = (seeds: (Buffer | Uint8Array)[]) => PublicKey.findProgramAddressSync(seeds, program.programId)[0];
  const b = (s: string) => Buffer.from(s);

  const admin = Keypair.generate(), custA = Keypair.generate(), custB = Keypair.generate(), stranger = Keypair.generate();
  const orgId = id(), incId = id(), evId = id(), trId = id();
  const org = pda([b("organisation"), Buffer.from(orgId)]);
  const member = (w: PublicKey) => pda([b("member"), org.toBuffer(), w.toBuffer()]);
  const incident = pda([b("incident"), org.toBuffer(), Buffer.from(incId)]);
  const evidence = pda([b("evidence"), incident.toBuffer(), Buffer.from(evId)]);
  const transfer = pda([b("transfer"), evidence.toBuffer(), Buffer.from(trId)]);

  const fund = async (k: Keypair) => {
    const sig = await provider.connection.requestAirdrop(k.publicKey, 2 * LAMPORTS_PER_SOL);
    await provider.connection.confirmTransaction(sig, "confirmed");
  };
  const fails = async (p: Promise<unknown>, name: string) => {
    try { await p; } catch (e: any) { assert.include(String(e), name); return; }
    assert.fail(`expected ${name}`);
  };

  before(async () => { for (const k of [admin, custA, custB, stranger]) await fund(k); });

  it("sets up an organisation and members", async () => {
    await program.methods.createOrganisation(orgId).accounts({ authority: admin.publicKey, organisation: org, member: member(admin.publicKey), systemProgram: SystemProgram.programId }).signers([admin]).rpc();
    for (const [k, role] of [[custA, { custodian: {} }], [custB, { custodian: {} }]] as const)
      await program.methods.addMember(role).accounts({ authority: admin.publicKey, organisation: org, wallet: k.publicKey, member: member(k.publicKey), systemProgram: SystemProgram.programId }).signers([admin]).rpc();
  });

  it("creates an incident and registers evidence", async () => {
    await program.methods.createIncident(incId, sha("incident")).accounts({ signer: custA.publicKey, organisation: org, member: member(custA.publicKey), incident, systemProgram: SystemProgram.programId }).signers([custA]).rpc();
    await program.methods.registerEvidence(evId, sha("file"), 1).accounts({ signer: custA.publicKey, organisation: org, member: member(custA.publicKey), incident, evidence, systemProgram: SystemProgram.programId }).signers([custA]).rpc();
    const ev = await (program.account as any).evidence.fetch(evidence);
    assert.equal(ev.custodian.toBase58(), custA.publicKey.toBase58());
  });

  it("rejects a wallet that is not a member", async () => {
    await fails(program.methods.registerEvidence(id(), sha("x"), 1).accounts({ signer: stranger.publicKey, organisation: org, member: member(stranger.publicKey), incident, evidence: pda([b("evidence"), incident.toBuffer(), Buffer.from(id())]), systemProgram: SystemProgram.programId }).signers([stranger]).rpc(), "");
  });

  it("transfers custody only when the recipient accepts", async () => {
    await program.methods.requestCustodyTransfer(trId).accounts({ signer: custA.publicKey, organisation: org, senderMember: member(custA.publicKey), recipientMember: member(custB.publicKey), incident, evidence, transfer, systemProgram: SystemProgram.programId }).signers([custA]).rpc();
    let ev = await (program.account as any).evidence.fetch(evidence);
    assert.equal(ev.custodian.toBase58(), custA.publicKey.toBase58(), "custody must not move on request");
    const resolve = (k: Keypair) => ({ signer: k.publicKey, organisation: org, member: member(k.publicKey), incident, evidence, transfer });
    await fails(program.methods.acceptCustodyTransfer().accounts(resolve(custA)).signers([custA]).rpc(), "WrongRecipient");
    await program.methods.acceptCustodyTransfer().accounts(resolve(custB)).signers([custB]).rpc();
    ev = await (program.account as any).evidence.fetch(evidence);
    assert.equal(ev.custodian.toBase58(), custB.publicKey.toBase58());
    await fails(program.methods.acceptCustodyTransfer().accounts(resolve(custB)).signers([custB]).rpc(), "TransferNotPending");
  });

  it("only a supervisor can close, and closing freezes the incident", async () => {
    const acc = (k: Keypair) => ({ signer: k.publicKey, organisation: org, member: member(k.publicKey), incident });
    await fails(program.methods.closeIncident().accounts(acc(custA)).signers([custA]).rpc(), "NotAuthorised");
    await program.methods.closeIncident().accounts(acc(admin)).signers([admin]).rpc();
    await fails(program.methods.registerEvidence(id(), sha("late"), 1).accounts({ signer: custB.publicKey, organisation: org, member: member(custB.publicKey), incident, evidence: pda([b("evidence"), incident.toBuffer(), Buffer.from(id())]), systemProgram: SystemProgram.programId }).signers([custB]).rpc(), "");
  });
});
