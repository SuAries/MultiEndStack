import { createWebHashHistory, type RouterHistory } from 'vue-router';

export function createAppHistory(): RouterHistory {
  return createWebHashHistory();
}
