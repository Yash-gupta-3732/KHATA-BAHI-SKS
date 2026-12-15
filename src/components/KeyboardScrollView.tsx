import React, { ComponentRef, useCallback, useEffect, useRef, useState } from 'react';
import {
  Dimensions,
  Keyboard,
  KeyboardEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  ScrollView,
  ScrollViewProps,
  StyleSheet,
  TextInput,
} from 'react-native';

interface KeyboardScrollViewProps extends ScrollViewProps {
  children: React.ReactNode;
  extraBottomPadding?: number;
}

export function KeyboardScrollView({
  children,
  style,
  contentContainerStyle,
  extraBottomPadding = 32,
  onScroll,
  onTouchEnd,
  ...rest
}: KeyboardScrollViewProps) {
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const scrollYRef = useRef(0);
  const keyboardTopYRef = useRef(0);
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  const scrollFocusedInputIntoView = useCallback((kbTopY: number) => {
    if (Platform.OS === 'web' || kbTopY <= 0) return;

    const focused = TextInput.State.currentlyFocusedInput();
    if (!focused || typeof focused.measureInWindow !== 'function') return;

    focused.measureInWindow((_x, y, _width, height) => {
      const inputBottom = y + height;
      const safeBottom = kbTopY - 24;
      if (inputBottom > safeBottom) {
        const delta = inputBottom - safeBottom;
        scrollRef.current?.scrollTo({
          y: Math.max(0, scrollYRef.current + delta),
          animated: true,
        });
      } else if (y < 60) {
        // Also prevent scrolling above the top navigation header
        const delta = 60 - y;
        scrollRef.current?.scrollTo({
          y: Math.max(0, scrollYRef.current - delta),
          animated: true,
        });
      }
    });
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web') return;

    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (event: KeyboardEvent) => {
      const height = Math.max(0, event.endCoordinates?.height ?? 0);
      const windowHeight = Dimensions.get('window').height;
      const topY = event.endCoordinates?.screenY || Math.max(0, windowHeight - height);

      setKeyboardHeight(height);
      keyboardTopYRef.current = topY;

      setTimeout(() => {
        scrollFocusedInputIntoView(topY);
      }, 90);
    });

    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
      keyboardTopYRef.current = 0;
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [scrollFocusedInputIntoView]);

  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollYRef.current = event.nativeEvent.contentOffset.y;
    onScroll?.(event);
  };

  const handleTouchEnd = (event: Parameters<NonNullable<ScrollViewProps['onTouchEnd']>>[0]) => {
    if (keyboardTopYRef.current > 0) {
      const topY = keyboardTopYRef.current;
      setTimeout(() => {
        scrollFocusedInputIntoView(topY);
      }, 130);
    }
    onTouchEnd?.(event);
  };

  const flattened = StyleSheet.flatten(contentContainerStyle) || {};
  const basePaddingBottom =
    typeof flattened.paddingBottom === 'number' ? flattened.paddingBottom : 24;
  const computedPaddingBottom =
    keyboardHeight > 0 ? basePaddingBottom + keyboardHeight + extraBottomPadding : basePaddingBottom;

  return (
    <ScrollView
      ref={scrollRef}
      style={style}
      contentContainerStyle={[contentContainerStyle, { paddingBottom: computedPaddingBottom }]}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      scrollEventThrottle={16}
      onScroll={handleScroll}
      onTouchEnd={handleTouchEnd}
      {...rest}>
      {children}
    </ScrollView>
  );
}
