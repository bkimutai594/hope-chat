export type CommandHandler = (args: string[]) => Promise<string> | string;

export interface PluginModule {
  name: string;
  run: CommandHandler;
}

export interface PairingSnapshot {
  linked: boolean;
  phone: string | null;
}

export interface PairingChallenge {
  challengeId: string;
  code: string;
  expiresInSeconds: number;
}

export interface PairingStore {
  snapshot: () => PairingSnapshot;
  createChallenge: (phone: string) => PairingChallenge;
  verify: (challengeId: string, code: string) => { phone: string } | null;
}

export interface ServerOptions {
  handleMessage: (text: string) => Promise<string | null>;
  pairingStore: PairingStore;
  verifyToken: string;
  appSecret: string;
}
