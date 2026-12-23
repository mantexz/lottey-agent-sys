export {};

declare global {
  interface Window {
    lotteryDesk: {
      loadState(): Promise<string | null>;
      saveState(payload: string): Promise<number>;
      createBackup(): Promise<string | null>;
    };
  }
}
