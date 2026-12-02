import test from 'node:test';
import assert from 'node:assert/strict';
import { auditActionLabel, auditTargetLabel } from '@/utils/audit-labels.ts';

test('auditActionLabel maps all admin, ai, and session action codes to Chinese', () => {
  assert.equal(auditActionLabel('roles:save'), '保存角色');
  assert.equal(auditActionLabel('roles:rename'), '重命名角色');
  assert.equal(auditActionLabel('menus:save'), '保存菜单');
  assert.equal(auditActionLabel('sessions:revoke'), '强制下线会话');
  assert.equal(auditActionLabel('ai:create'), '创建 AI 配置');
  assert.equal(auditActionLabel('ai:update'), '更新 AI 配置');
  assert.equal(auditActionLabel('ai:delete'), '删除 AI 配置');
  assert.equal(auditActionLabel('ai:activate'), '切换活动 AI 配置');
  assert.equal(auditActionLabel('ai-studio:prompt:create'), '创建 Prompt 模板');
  assert.equal(auditActionLabel('ai-studio:call:create'), '记录 AI 调用');
  assert.equal(auditActionLabel('custom:event'), 'custom · event');
  assert.equal(auditActionLabel('   '), '未知操作');
});

test('auditTargetLabel formats numeric IDs and empty targets', () => {
  assert.equal(auditTargetLabel('42'), 'ID 42');
  assert.equal(auditTargetLabel('admin'), 'admin');
  assert.equal(auditTargetLabel(''), '—');
});
