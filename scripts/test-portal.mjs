// Member portal permission rules (src/lib/portal.ts). No server and no database: these are the pure
// functions that the portal's server actions call after resolving the actor from the session.
import assert from "node:assert/strict";
import {
  agendaRemainingSeconds,
  allowedStages,
  canJoinMeeting,
  canManageReferral,
  canRunMeeting,
  canSeeMeeting,
  canTransition,
  canViewReferral,
  cleanJoinUrl,
  pollResults,
  REFERRAL_STAGES,
} from "../src/lib/portal.ts";

let passed = 0;
const test = (name, fn) => {
  fn();
  passed += 1;
  console.log(`  ok  ${name}`);
};

const member = { type: "member", memberId: "m1", isLead: false, isAdmin: false, departmentIds: ["d1"] };
const lead = { type: "member", memberId: "l1", isLead: true, isAdmin: false, departmentIds: ["d2"] };
const admin = { type: "admin", memberId: null, isLead: true, isAdmin: true, departmentIds: [] };

test("only leads and the administrator work referrals", () => {
  assert.equal(canManageReferral(member, { referrerId: "x" }), false);
  assert.equal(canManageReferral(lead, { referrerId: "x" }), true);
  assert.equal(canManageReferral(admin, { referrerId: "x" }), true);
});

test("a lead can never decide on their own referral; the administrator can", () => {
  assert.equal(canManageReferral(lead, { referrerId: "l1" }), false);
  assert.equal(canManageReferral(admin, { referrerId: "l1" }), true);
});

test("a referral is visible to its referrer and to leads, nobody else", () => {
  assert.equal(canViewReferral(member, { referrerId: "m1" }), true);
  assert.equal(canViewReferral(member, { referrerId: "m2" }), false);
  assert.equal(canViewReferral(lead, { referrerId: "m2" }), true);
  assert.equal(canViewReferral({ isLead: false, memberId: null }, { referrerId: null }), false);
});

test("referral stages only move along allowed paths", () => {
  assert.equal(canTransition("referred", "screening"), true);
  assert.equal(canTransition("referred", "hired"), false);
  assert.equal(canTransition("screening", "offer"), false);
  assert.equal(canTransition("offer", "hired"), true);
  assert.deepEqual(allowedStages("hired"), []);
  assert.equal(canTransition("declined", "screening"), true);
  for (const stage of REFERRAL_STAGES) assert.equal(canTransition(stage, stage), false, `${stage} to itself`);
});

test("department meetings are hidden from other departments", () => {
  assert.equal(canSeeMeeting(member, { departmentId: null }), true);
  assert.equal(canSeeMeeting(member, { departmentId: "d1" }), true);
  assert.equal(canSeeMeeting(member, { departmentId: "d2" }), false);
  assert.equal(canSeeMeeting(lead, { departmentId: "d1" }), true);
  assert.equal(canSeeMeeting(admin, { departmentId: "d9" }), true);
});

test("only the host, a lead, or the administrator runs a meeting", () => {
  assert.equal(canRunMeeting(member, { hostId: "m1" }), true);
  assert.equal(canRunMeeting(member, { hostId: "m2" }), false);
  assert.equal(canRunMeeting(lead, { hostId: "m2" }), true);
  assert.equal(canRunMeeting(admin, { hostId: null }), true);
});

test("joining needs a member, a live meeting, and visibility", () => {
  assert.equal(canJoinMeeting(member, { departmentId: null, status: "live" }), true);
  assert.equal(canJoinMeeting(member, { departmentId: null, status: "scheduled" }), false);
  assert.equal(canJoinMeeting(member, { departmentId: null, status: "ended" }), false);
  assert.equal(canJoinMeeting(member, { departmentId: "d2", status: "live" }), false);
  assert.equal(canJoinMeeting(admin, { departmentId: null, status: "live" }), false);
});

test("call links must be plain https addresses", () => {
  assert.equal(cleanJoinUrl(""), "");
  assert.equal(cleanJoinUrl(undefined), "");
  assert.equal(cleanJoinUrl("https://meet.google.com/abc-defg-hij"), "https://meet.google.com/abc-defg-hij");
  for (const bad of [
    "http://zoom.us/j/1",
    "javascript:alert(1)",
    "data:text/html,hi",
    "https://user:pw@zoom.us/j/1",
    "https://localhost/x",
    "https://127.0.0.1/x",
    "https://[::1]/x",
    "https://intranet/x",
    "https://printer.local/x",
    "https://zoom.us/j/1 and more",
    "ftp://zoom.us/x",
    "//zoom.us/x",
    `https://zoom.us/${"a".repeat(500)}`,
    42,
  ]) {
    assert.equal(cleanJoinUrl(bad), null, `should reject ${String(bad).slice(0, 40)}`);
  }
});

test("poll results ignore out-of-range votes", () => {
  assert.deepEqual(pollResults(3, [0, 0, 1, 2, 5, -1, 1.5]), [2, 1, 1]);
});

test("agenda timer counts down and goes negative", () => {
  assert.equal(agendaRemainingSeconds(0, 5, 0), 300);
  assert.equal(agendaRemainingSeconds(0, 5, 60_000), 240);
  assert.equal(agendaRemainingSeconds(0, 1, 90_000), -30);
});

console.log(`\n${passed} portal rule checks passed.`);
