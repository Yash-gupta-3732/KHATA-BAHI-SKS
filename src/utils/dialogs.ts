import { Alert, Platform } from 'react-native';

export interface ConfirmActionOptions {
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  destructive?: boolean;
  onConfirm: () => void | Promise<void>;
}

type ConfirmHandler = (options: ConfirmActionOptions) => void;

let activeConfirmHandler: ConfirmHandler | null = null;

export function registerConfirmHandler(handler: ConfirmHandler): () => void {
  activeConfirmHandler = handler;
  return () => {
    if (activeConfirmHandler === handler) {
      activeConfirmHandler = null;
    }
  };
}

export function showAlert(title: string, message?: string): void {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.alert(message ? `${title}\n\n${message}` : title);
    return;
  }
  Alert.alert(title, message);
}

export function confirmAction(options: ConfirmActionOptions): void {
  if (activeConfirmHandler) {
    activeConfirmHandler(options);
    return;
  }

  const {
    title,
    message,
    confirmText = 'Confirm',
    cancelText = 'Cancel',
    destructive = false,
    onConfirm,
  } = options;

  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const accepted = window.confirm(`${title}\n\n${message}`);
    if (accepted) {
      void onConfirm();
    }
    return;
  }

  Alert.alert(title, message, [
    { text: cancelText, style: 'cancel' },
    {
      text: confirmText,
      style: destructive ? 'destructive' : 'default',
      onPress: () => {
        void onConfirm();
      },
    },
  ]);
}
