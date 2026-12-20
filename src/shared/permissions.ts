/** Human-readable labels for permission keys, in Chrome's wording. */
export const PERMISSION_LABELS: Record<string, string> = {
  camera: 'Use your camera',
  microphone: 'Use your microphone',
  notifications: 'Show notifications',
  geolocation: 'Know your location',
  midi: 'Use your MIDI devices',
  'clipboard-read': 'See text and images copied to the clipboard',
  openExternal: 'Open links with an external application',
  keyboardLock: 'Lock and use your keyboard',
  'idle-detection': 'Know when you are actively using this device',
  'window-management': 'Manage windows on all your displays',
  'storage-access': 'Use info it has saved about you',
  'speaker-selection': 'Choose audio output devices',
  fileSystem: 'Edit files on your device'
}

export function permissionLabel(key: string): string {
  return PERMISSION_LABELS[key] ?? `Use "${key}"`
}
