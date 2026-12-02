import test from 'node:test';
import assert from 'node:assert/strict';
import { feedback, reportSuccess, reportValidation } from '@/utils/feedback.ts';

test('feedback queues deduplicated non-blocking notices and clears timers on dismiss/clear', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  feedback.clear();
  try {
    const first = feedback.success('保存成功');
    const duplicate = feedback.success('保存成功');
    assert.equal(first.id, duplicate.id);
    assert.equal(feedback.getNotices().length, 1);

    const second = feedback.info('同步完成');
    assert.equal(feedback.getNotices().length, 2);
    assert.equal(feedback.getSnapshot()?.id, second.id);

    feedback.dismiss(first.id);
    assert.equal(feedback.getNotices().length, 1);

    t.mock.timers.tick(3500);
    assert.equal(feedback.getNotices().length, 0);

    const validation = reportValidation('表单有误');
    assert.equal(validation, '表单有误');
    assert.equal(feedback.getNotices().length, 0);

    reportSuccess('已完成');
    assert.equal(feedback.getNotices().length, 1);
  } finally {
    feedback.clear();
    t.mock.timers.reset();
  }
});
