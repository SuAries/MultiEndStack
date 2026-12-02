import { connectMicroChild } from '../micro/child';

export function installMicroChild(unmount: () => void): void {
  connectMicroChild(unmount);
}
