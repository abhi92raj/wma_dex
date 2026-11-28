// Orchestration over the real HiveTask shape (src/server/orchestration.ts): statuses
// todo/doing/blocked/done, assignee, enforced approvals via Ask me (D6), retry limits.
const test = require('node:test');
const assert = require('node:assert/strict');
const loadTs = require('./load-ts.cjs');
const { buildOrchestrationGraph, retryHiveTask, requestTaskApproval, resolveTaskApproval, approvalQuestion } = loadTs('src/server/orchestration.ts');

function stubHive(tasks) {
  const state = { tasks: tasks.map((t) => ({ dependsOn: [], priority: 1, createdAt: '2026-01-01', ...t })) };
  return {
    state,
    tasks: () => ({ tasks: state.tasks }),
    patchTask: (id, patch) => {
      const i = state.tasks.findIndex((t) => t.id === id);
      if (i < 0) return false;
      state.tasks[i] = { ...state.tasks[i], ...patch, id: state.tasks[i].id };
      return true;
    }
  };
}

test('workloads group by assignee and count the real statuses', () => {
  const hive = stubHive([
    { id: 'A', title: 'a', status: 'todo', assignee: 'pam' },
    { id: 'B', title: 'b', status: 'doing', assignee: 'pam' },
    { id: 'C', title: 'c', status: 'done', assignee: 'jim' },
    { id: 'D', title: 'd', status: 'blocked' }
  ]);
  const g = buildOrchestrationGraph(hive);
  const pam = g.workloads.find((w) => w.agentId === 'pam');
  assert.deepEqual({ total: pam.total, todo: pam.todo, doing: pam.doing }, { total: 2, todo: 1, doing: 1 });
  assert.equal(g.workloads.find((w) => w.agentId === 'jim').done, 1);
  assert.equal(g.workloads.find((w) => w.agentId === 'unassigned').blocked, 1);
});

test('ready = todo, dependencies done, not waiting for approval; cycles are flagged', () => {
  const hive = stubHive([
    { id: 'A', title: 'a', status: 'done' },
    { id: 'B', title: 'b', status: 'todo', dependsOn: ['A'] },
    { id: 'C', title: 'c', status: 'todo', dependsOn: ['B'] },
    { id: 'X', title: 'x', status: 'todo', dependsOn: ['Y'] },
    { id: 'Y', title: 'y', status: 'todo', dependsOn: ['X'] }
  ]);
  const g = buildOrchestrationGraph(hive);
  assert.deepEqual(g.readyTaskIds, ['B']);
  assert.equal(g.hasDeadlock, true);
});

test('retry puts the card back in To do (a real status) and stops at the limit', () => {
  const hive = stubHive([{ id: 'T', title: 't', status: 'blocked', retries: 1, maxRetries: 2 }]);
  const r = retryHiveTask(hive, 'T');
  assert.equal(r.ok, true);
  assert.equal(hive.state.tasks[0].status, 'todo');
  assert.equal(hive.state.tasks[0].retries, 2);
  const again = retryHiveTask(hive, 'T');
  assert.equal(again.ok, false);
  assert.match(again.error, /Retry limit/);
  assert.equal(retryHiveTask(hive, 'nope').ok, false);
});

test('approval is enforced: blocked with an Ask me question until approved', () => {
  const hive = stubHive([{ id: 'T', title: 'Ship it', status: 'todo' }]);
  assert.equal(requestTaskApproval(hive, 'T').ok, true);
  const held = hive.state.tasks[0];
  assert.equal(held.status, 'blocked');
  assert.equal(held.approvalStatus, 'pending');
  const qa = held.humanQA.find((q) => q.q === approvalQuestion('Ship it'));
  assert.deepEqual(qa.options.map((o) => o.label), ['Approve', 'Reject']);
  assert.deepEqual(buildOrchestrationGraph(hive).readyTaskIds, [], 'not ready while waiting');
  assert.equal(retryHiveTask(hive, 'T').ok, false, 'no retry around an approval');

  assert.equal(resolveTaskApproval(hive, 'T', true, 'looks good').ok, true);
  const done = hive.state.tasks[0];
  assert.equal(done.status, 'todo');
  assert.equal(done.approvalStatus, 'approved');
  assert.match(done.humanQA.find((q) => q.q === approvalQuestion('Ship it')).a, /^Approve — looks good/);
  assert.deepEqual(buildOrchestrationGraph(hive).readyTaskIds, ['T']);
});

test('a rejected task stays blocked with the note', () => {
  const hive = stubHive([{ id: 'T', title: 'Risky', status: 'todo' }]);
  requestTaskApproval(hive, 'T');
  resolveTaskApproval(hive, 'T', false, 'too risky');
  const t = hive.state.tasks[0];
  assert.equal(t.status, 'blocked');
  assert.equal(t.approvalStatus, 'rejected');
  assert.equal(t.approvalNote, 'too risky');
});
