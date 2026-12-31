export interface GoogleIdentity {
  initialize(config: {
    client_id: string;
    callback: (response: { credential: string }) => void;
  }): void;
  renderButton(element: HTMLElement, config: { type: 'standard'; size: 'large' }): void;
}

export type GoogleButtonStatus = 'loading' | 'ready' | 'failed' | 'unconfigured';

export interface GoogleSignInEmits {
  credential: [value: string];
}
