export {};

declare global {
  interface Window {
    lotteryDesk: {
      loadState(): Promise<string | null>;
      saveState(payload: string): Promise<number>;
      createBackup(): Promise<string | null>;
      exportData(contents: string): Promise<string | null>;
      openData(): Promise<string | null>;
      importData(payload: string): Promise<number>;
      openExternal(url: string): Promise<void>;
    };
  }
}
