import { createWebHistory, type RouterHistory } from 'vue-router';

/** Web default — desktop targets replace with hash history. */
export function createAppHistory(): RouterHistory {
  return createWebHistory();
}
