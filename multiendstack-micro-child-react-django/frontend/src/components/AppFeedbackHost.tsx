import { useSyncExternalStore } from 'react';
import { feedback } from '@/utils/feedback';

export function AppFeedbackHost() {
  const notices = useSyncExternalStore(feedback.subscribe, feedback.getNotices);

  if (!notices.length) return null;

  return (
    <div className="feedback-toast-stack" aria-label="系统通知">
      {notices.map((item) => {
        const assertive = item.tone === 'error' || item.tone === 'warning';
        return (
          <div
            key={item.id}
            className="feedback-toast"
            data-tone={item.tone}
            role={assertive ? 'alert' : 'status'}
            aria-live={assertive ? 'assertive' : 'polite'}
          >
            <div className="feedback-toast-content">
              <strong className="feedback-toast-title">{item.title}</strong>
              <p className="feedback-toast-message">{item.message}</p>
            </div>
            <button
              type="button"
              className="icon-button feedback-toast-close"
              aria-label="关闭提示"
              onClick={() => feedback.dismiss(item.id)}
            >
              ×
            </button>
          </div>
        );
      })}
    </div>
  );
}
