import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { createElement, useState, type ReactNode } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text as RNText, TextInput, View, type StyleProp, type TextInputProps, type TextProps, type TextStyle, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Rect } from 'react-native-svg';
import { clock, shortDay, toDate, toDay, toTime } from './lib/dates';

export const C = {
  bg: '#F9F7F7', card: '#FFFFFF', ink: '#2A1519', soft: '#6A565A', line: '#CDC3C5', field: '#A8979B',
  red: '#CC1438', redInk: '#B00F2E', peach: '#FFE4DC', green: '#0A7A45', greenInk: '#0A6B3D', mint: '#DDF3E6',
  amber: '#FFEDCF', amberInk: '#864600', violet: '#E3DFFF', violetInk: '#43369B',
};
/** On a computer's wide screen, the web version stays as wide as a phone. */
export const COLUMN: ViewStyle | null = Platform.OS === 'web' ? { width: '100%', maxWidth: 480, alignSelf: 'center' } : null;
export const ICON = {
  pill: 'M8.5 20.5a5 5 0 0 1-5-5c0-1.3.5-2.6 1.5-3.5l7-7a5 5 0 0 1 7 7l-7 7a5 5 0 0 1-3.5 1.5zM8.5 8.5l7 7',
  test: 'M9 3.5h6M10 3.5v6L4.8 18a1.8 1.8 0 0 0 1.5 2.5h11.4a1.8 1.8 0 0 0 1.5-2.5L14 9.5v-6M7.5 14.5h9',
  appt: 'M6 3.5v5a4 4 0 0 0 8 0v-5M10 12.5v3a5 5 0 0 0 10 0v-2M20 13.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  today: 'M4 6.5l1.5 1.5L8 5M11 6.5h9M4 12.5L5.5 14 8 11M11 12.5h9M4 18.5L5.5 20 8 17M11 18.5h9',
  week: 'M4 6h16v14H4zM4 10.5h16M8 3.5v4M16 3.5v4M8.5 15l2.5 2.5 4.5-4.5',
  bell: 'M6 9a6 6 0 0 1 12 0c0 6 2 7 2 8H4c0-1 2-2 2-8zM10 20.5h4',
  mail: 'M3.5 6h17v12.5h-17zM4 6.5l8 6.5 8-6.5',
  camera: 'M4 7.5h3.5l1.5-2.5h6l1.5 2.5H20v12H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  plus: 'M12 5v14M5 12h14', close: 'M6 6l12 12M18 6L6 18', back: 'M19 12H5M11 6l-6 6 6 6', next: 'M9 5.5l6.5 6.5L9 18.5', prev: 'M15 5.5L8.5 12l6.5 6.5',
  check: 'M5 12.5l4.5 4.5L19 7.5', dash: 'M7 12h10', query: 'M9 9a3 3 0 1 1 4.5 2.6c-1 .6-1.5 1.2-1.5 2.4M12 17.5v.01',
};
export function Icon({ d, size = 24, color = C.ink, width = 2 }: { d: string; size?: number; color?: string; width?: number }) {
  return <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round"><Path d={d} /></Svg>;
}

const FONT = { 400: 'Figtree_400Regular', 600: 'Figtree_600SemiBold', 700: 'Figtree_700Bold', 800: 'Figtree_800ExtraBold' } as const;
type TProps = TextProps & { size?: number; weight?: keyof typeof FONT; color?: string; style?: StyleProp<TextStyle> };
export function T({ size = 16, weight = 400, color = C.ink, style, ...p }: TProps) {
  return <RNText {...p} style={[{ fontFamily: FONT[weight], fontSize: size, lineHeight: Math.round(size * 1.33), color }, style]} />;
}
export const H1 = ({ children }: { children: ReactNode }) => <T accessibilityRole="header" size={34} weight={800} style={{ lineHeight: 40, letterSpacing: -0.6 }}>{children}</T>;
export const H2 = ({ children }: { children: ReactNode }) => <T accessibilityRole="header" size={19} weight={700}>{children}</T>;

export const Card = ({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) => <View style={[s.card, style]}>{children}</View>;
export const Section = ({ title, children }: { title: string; children: ReactNode }) => <View style={{ gap: 8 }}><H2>{title}</H2>{children}</View>;
export const Bubble = ({ icon, color, bg }: { icon: string; color: string; bg: string }) => <View style={[s.bubble, { backgroundColor: bg }]}><Icon d={icon} color={color} /></View>;

type BProps = { label: string; onPress: () => void; kind?: 'main' | 'plain' | 'quiet'; grow?: boolean; hint?: string };
export function Button({ label, onPress, kind = 'plain', grow, hint }: BProps) {
  return (
    <Pressable accessibilityRole="button" accessibilityHint={hint} onPress={onPress} style={({ pressed }) => [s.button, kind === 'main' && s.main, kind === 'quiet' && s.quiet, grow && { flex: 1 }, pressed && { opacity: 0.75 }]}>
      <T size={kind === 'main' ? 18 : 17} weight={kind === 'main' ? 700 : 600} color={kind === 'main' ? '#FFFFFF' : kind === 'quiet' ? C.redInk : C.ink} style={{ textAlign: 'center' }}>{label}</T>
    </Pressable>
  );
}
export function RoundButton({ icon, label, onPress, disabled }: { icon: string; label: string; onPress: () => void; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) => [s.round, (pressed || disabled) && { opacity: disabled ? 0.35 : 0.7 }]}><Icon d={icon} /></Pressable>;
}
export function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress} style={[s.chip, on && { backgroundColor: C.red, borderColor: C.red }]}>
      <T size={15} weight={600} color={on ? '#FFFFFF' : C.ink}>{label}</T>
    </Pressable>
  );
}
export const Chips = ({ label, children }: { label?: string; children: ReactNode }) => <View style={{ gap: 8 }}>{label ? <T weight={700}>{label}</T> : null}<View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>{children}</View></View>;

export function Switch({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: on }} onPress={onPress} hitSlop={6} style={[s.track, { backgroundColor: on ? C.green : '#85747A' }]}>
      <View style={[s.thumb, on && { alignSelf: 'flex-end' }]} />
    </Pressable>
  );
}

export const Problem = ({ children }: { children: ReactNode }) => <T accessibilityRole="alert" accessibilityLiveRegion="polite" weight={600} color={C.redInk}>{children}</T>;
export function Field({ label, error, style, ...p }: TextInputProps & { label: string; error?: string | false }) {
  return (
    <View style={{ gap: 8 }}>
      <T weight={700}>{label}</T>
      <TextInput accessibilityLabel={label} placeholderTextColor="#7A686C" {...p} style={[s.input, p.multiline && { minHeight: 96, paddingTop: 14, textAlignVertical: 'top' }, style]} />
      {error ? <Problem>{error}</Problem> : null}
    </View>
  );
}

/** A date or time field that opens the phone's own picker. */
export function PickField({ mode, value, onChange, label, min, tint }: { mode: 'date' | 'time'; value: string; onChange: (v: string) => void; label: string; min?: string; tint?: boolean }) {
  const [open, setOpen] = useState(false);
  const insets = useSafeAreaInsets();
  const date = mode === 'date' ? toDate(value) : toDate(toDay(new Date()), value);
  const pick = (d: Date) => onChange(mode === 'date' ? toDay(d) : toTime(d));
  const box = [s.input, { flex: 1, justifyContent: 'center' as const }, tint && { backgroundColor: C.peach }];
  if (Platform.OS === 'web')
    return createElement('input', { type: mode, value, min, 'aria-label': label, onChange: (e: { target: { value: string } }) => e.target.value && onChange(e.target.value), style: { ...StyleSheet.flatten(box), fontFamily: 'Figtree_600SemiBold', minWidth: 0, padding: '0 14px', boxSizing: 'border-box', borderStyle: 'solid' } });
  const minimumDate = min ? toDate(min) : undefined;
  const press = () => (Platform.OS === 'android' ? DateTimePickerAndroid.open({ value: date, mode, minimumDate, onValueChange: (_e, d) => pick(d) }) : setOpen(true));
  const text = mode === 'date' ? shortDay(value) : clock(value);
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${text}`} accessibilityHint="Opens a picker" onPress={press} style={box}><T size={17} weight={600}>{text}</T></Pressable>
      {open ? (
        <Modal transparent animationType="slide" onRequestClose={() => setOpen(false)}>
          <Pressable accessibilityLabel="Close" style={s.shade} onPress={() => setOpen(false)} />
          <View style={[s.sheet, { paddingBottom: insets.bottom + 20 }]}>
            <T size={20} weight={800}>{label}</T>
            <DateTimePicker value={date} mode={mode} display={mode === 'date' ? 'inline' : 'spinner'} minimumDate={minimumDate} themeVariant="light" accentColor={C.red} onValueChange={(_e, d) => pick(d)} />
            <Button kind="main" label="Done" onPress={() => setOpen(false)} />
          </View>
        </Modal>
      ) : null}
    </>
  );
}

export function Sheet({ title, detail, onClose, children }: { title: string; detail?: string; onClose: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, justifyContent: 'flex-end' }} accessibilityViewIsModal>
        <Pressable accessibilityLabel="Close" accessibilityRole="button" style={s.shade} onPress={onClose} />
        <View style={[s.sheet, COLUMN, { maxHeight: '88%', paddingBottom: 0 }]}>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}><T accessibilityRole="header" size={24} weight={800}>{title}</T>{detail ? <T color={C.soft}>{detail}</T> : null}</View>
            <RoundButton icon={ICON.close} label="Close" onPress={onClose} />
          </View>
          <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: insets.bottom + 20 }} showsVerticalScrollIndicator={false}>{children}</ScrollView>
        </View>
      </View>
    </Modal>
  );
}
/** The app icon: a pill that makes a tick. */
export function Logo({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 1024 1024" fill="none" strokeLinecap="round">
      <Rect width={1024} height={1024} rx={230} fill={C.red} />
      <Path d="M286 556L430 700" stroke="#FFC9BA" strokeWidth={168} />
      <Path d="M430 700L750 380" stroke={C.red} strokeWidth={224} />
      <Path d="M430 700L750 380" stroke="#FFFFFF" strokeWidth={168} />
      <Path d="M530.6 480.6L649.4 599.4" stroke={C.red} strokeWidth={28} strokeLinecap="butt" />
    </Svg>
  );
}
export function Brand({ large }: { large?: boolean }) {
  return (
    <View accessible accessibilityRole="image" accessibilityLabel="Sanotick" style={large ? { alignItems: 'center', gap: 16 } : { flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Logo size={large ? 112 : 36} />
      <T size={large ? 40 : 22} weight={800} style={{ letterSpacing: large ? -1 : -0.4 }}>Sanotick</T>
      {large ? <T size={18} weight={600} color={C.soft}>Take it. Tick it.</T> : null}
    </View>
  );
}
/** `brand` shows the logo at the top. Forms leave it out, to keep the way back first. */
export function Screen({ children, brand }: { children: ReactNode; brand?: boolean }) {
  const insets = useSafeAreaInsets();
  return <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: 20, paddingTop: insets.top + 20, paddingBottom: 110, gap: 20 }}>{brand ? <Brand /> : null}{children}</ScrollView>;
}

const s = StyleSheet.create({
  card: { backgroundColor: C.card, borderRadius: 20, shadowColor: C.ink, shadowOpacity: 0.1, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  bubble: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  button: { minHeight: 54, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 16, backgroundColor: C.card, borderWidth: 1.5, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  main: { backgroundColor: C.red, borderColor: C.red },
  quiet: { backgroundColor: 'transparent', borderColor: 'transparent' },
  round: { width: 48, height: 48, borderRadius: 24, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center', shadowColor: C.ink, shadowOpacity: 0.14, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  chip: { flexGrow: 1, minWidth: 44, minHeight: 46, paddingHorizontal: 9, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: C.card, borderWidth: 1.5, borderColor: C.line },
  track: { width: 64, height: 36, borderRadius: 18, padding: 4 },
  thumb: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#FFFFFF' },
  input: { minHeight: 54, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1.5, borderColor: C.field, backgroundColor: C.card, color: C.ink, fontSize: 17, fontFamily: 'Figtree_400Regular' },
  shade: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(42,21,25,0.45)' },
  sheet: { marginTop: 'auto', backgroundColor: C.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, gap: 16 },
});
