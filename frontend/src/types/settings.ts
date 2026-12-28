export type ThemeMode = 'electric' | 'monochrome';

export type ResponseStyle = 'concise' | 'balanced' | 'detailed';

export type FontSize = 'small' | 'medium' | 'large';

export interface AppSettings {
  theme: ThemeMode;
  responseStyle: ResponseStyle;
  fontSize: FontSize;
  sendOnEnter: boolean;
  showTimestamps: boolean;
  voiceEnabled: boolean;
  systemInstructions: string;
  compactSidebarByDefault: boolean;
}

export interface UserProfilePreview {
  displayName: string;
  subtitle: string;
  initials: string;
  authStatus: 'local_dev' | 'not_configured';
}
