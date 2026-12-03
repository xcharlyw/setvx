import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, View, type PressableProps, type StyleProp, type ViewStyle } from "react-native";

/**
 * A key: the look lives on a plain View, an invisible Pressable on top
 * handles touches. NativeWind 4 drops Pressable's function-style
 * (`style={({ pressed }) => …}`), which rendered the timer keys unstyled on
 * device; this keeps styling independent of NativeWind's Pressable wrapper.
 */
export function PressableBox({
  style,
  pressedStyle,
  children,
  onPressIn,
  onPressOut,
  ...rest
}: Omit<PressableProps, "style" | "children"> & {
  style?: StyleProp<ViewStyle>;
  pressedStyle?: StyleProp<ViewStyle>;
  children?: ReactNode;
}) {
  const [pressed, setPressed] = useState(false);
  return (
    <View style={[style, pressed && pressedStyle]}>
      {children}
      <Pressable
        {...rest}
        style={StyleSheet.absoluteFill}
        onPressIn={(e) => {
          setPressed(true);
          onPressIn?.(e);
        }}
        onPressOut={(e) => {
          setPressed(false);
          onPressOut?.(e);
        }}
      />
    </View>
  );
}
