import { Figtree_400Regular } from '@expo-google-fonts/figtree/400Regular';
import { Figtree_600SemiBold } from '@expo-google-fonts/figtree/600SemiBold';
import { Figtree_700Bold } from '@expo-google-fonts/figtree/700Bold';
import { Figtree_800ExtraBold } from '@expo-google-fonts/figtree/800ExtraBold';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { BackHandler, Pressable, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { findDose } from './src/lib/schedule';
import type { DoseRef, Medicine, Visit } from './src/lib/types';
import { MedicineForm, VisitForm } from './src/screens/forms';
import { AccountProvider } from './src/account';
import { RelativeForm } from './src/screens/relative';
import { ScanForm } from './src/screens/scan';
import { AddSheet, DoseSheet, MedicineSheet, RemindersSheet, Ringing, VisitSheet } from './src/screens/sheets';
import { Medicines, Today, Visits, Week } from './src/screens/tabs';
import { StoreProvider, useStore } from './src/store';
import { Brand, C, COLUMN, Icon, ICON, T } from './src/ui';

type Tab = 'today' | 'week' | 'visits' | 'meds';
type Form = { kind: 'scan' } | { kind: 'relative' } | { kind: 'med'; med?: Medicine } | { kind: 'test' | 'appt'; visit?: Visit };
type Open = { kind: 'add' } | { kind: 'reminders' } | { kind: 'dose'; ref: DoseRef } | { kind: 'med' | 'visit'; id: string };

function Main() {
  const { data, now, toast, undo, ringing, stopRinging } = useStore();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<Tab>('today');
  const [form, setForm] = useState<Form | null>(null);
  const [sheet, setSheet] = useState<Open | null>(null);
  const close = () => setSheet(null);
  const openForm = (f: Form) => { setSheet(null); setForm(f); };

  // A tapped reminder comes before anything that was open.
  useEffect(() => { if (ringing) { setSheet(null); setForm(null); setTab('today'); } }, [ringing]);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (ringing) stopRinging(); else if (form) setForm(null); else if (tab !== 'today') setTab('today'); else return false;
      return true;
    });
    return () => sub.remove();
  }, [ringing, form, tab, stopRinging]);

  const open = {
    dose: (d: DoseRef) => setSheet({ kind: 'dose', ref: { date: d.date, key: d.key } }), visit: (v: Visit) => setSheet({ kind: 'visit', id: v.id }), med: (m: Medicine) => setSheet({ kind: 'med', id: m.id }),
    add: (kind: 'scan' | 'med' | 'test' | 'appt') => openForm({ kind }), reminders: () => setSheet({ kind: 'reminders' }), relative: () => openForm({ kind: 'relative' }),
  };
  const dose = sheet?.kind === 'dose' ? findDose(data, sheet.ref, now) : undefined;
  const med = sheet?.kind === 'med' ? data.meds.find((m) => m.id === sheet.id) : undefined;
  const visit = sheet?.kind === 'visit' ? data.visits.find((v) => v.id === sheet.id) : undefined;
  const nav = !ringing && !form;
  const item = (t: Tab, icon: string, label: string) => {
    const on = tab === t, color = on ? C.red : C.soft;
    return <Pressable key={t} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => setTab(t)} style={{ flex: 1, alignItems: 'center', paddingVertical: 8, gap: 2 }}><Icon d={icon} size={26} color={color} /><T size={14} weight={600} color={color} maxFontSizeMultiplier={1.15}>{label}</T></Pressable>;
  };
  return (
    <View style={[{ flex: 1, backgroundColor: C.bg }, COLUMN]}>
      <View style={{ flex: 1 }}>
        {ringing ? <Ringing refs={ringing} />
          : form?.kind === 'med' ? <MedicineForm med={form.med} close={() => setForm(null)} saved={() => { setForm(null); setTab('meds'); }} />
          : form?.kind === 'scan' ? <ScanForm close={() => setForm(null)} saved={() => { setForm(null); setTab('meds'); }} byHand={() => setForm({ kind: 'med' })} />
          : form?.kind === 'relative' ? <RelativeForm close={() => setForm(null)} />
          : form ? <VisitForm kind={form.kind} visit={form.visit} close={() => setForm(null)} saved={() => { setForm(null); setTab('visits'); }} />
          : tab === 'today' ? <Today open={open} /> : tab === 'week' ? <Week open={open} /> : tab === 'visits' ? <Visits open={open} /> : <Medicines open={open} />}
      </View>
      {toast && !form ? (
        <View accessibilityLiveRegion="polite" style={{ position: 'absolute', left: 16, right: 16, bottom: insets.bottom + (nav ? 88 : 16), backgroundColor: C.ink, borderRadius: 16, paddingLeft: 16, paddingRight: 4, flexDirection: 'row', alignItems: 'center' }}>
          <T weight={600} color="#FFFFFF" style={{ flex: 1, paddingVertical: 14 }}>{toast.text}</T>
          {toast.undo ? <Pressable accessibilityRole="button" onPress={undo} style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: 14 }}><T weight={700} color="#FFC9BA">Undo</T></Pressable> : null}
        </View>
      ) : null}
      {nav ? (
        <View accessibilityRole="tablist" style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: C.card, paddingTop: 6, paddingHorizontal: 6, paddingBottom: Math.max(insets.bottom, 8), borderTopWidth: 1, borderTopColor: '#EBE4E5' }}>
          {item('today', ICON.today, 'Today')}{item('week', ICON.week, 'Week')}
          <Pressable accessibilityRole="button" accessibilityLabel="Add a medicine, test or appointment" onPress={() => setSheet({ kind: 'add' })} style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: C.red, alignItems: 'center', justifyContent: 'center', marginHorizontal: 4 }}><Icon d={ICON.plus} size={28} color="#FFFFFF" width={2.5} /></Pressable>
          {item('visits', ICON.appt, 'Visits')}{item('meds', ICON.pill, 'Medicines')}
        </View>
      ) : null}
      {sheet?.kind === 'add' ? <AddSheet close={close} add={open.add} /> : null}
      {sheet?.kind === 'reminders' ? <RemindersSheet close={close} relative={open.relative} /> : null}
      {dose ? <DoseSheet dose={dose} close={close} /> : null}
      {med ? <MedicineSheet med={med} close={close} edit={() => openForm({ kind: 'med', med })} /> : null}
      {visit ? <VisitSheet visit={visit} close={close} edit={() => openForm({ kind: visit.kind, visit })} /> : null}
    </View>
  );
}

export default function App() {
  const [loaded, failed] = useFonts({ Figtree_400Regular, Figtree_600SemiBold, Figtree_700Bold, Figtree_800ExtraBold });
  if (!loaded && !failed) return null;
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <StoreProvider fallback={(problem) => <View style={{ flex: 1, justifyContent: 'center', gap: 32, padding: 32, backgroundColor: C.bg }}><Brand large />{problem ? <T size={18} style={{ textAlign: 'center' }}>{problem}</T> : null}</View>}><AccountProvider><Main /></AccountProvider></StoreProvider>
    </SafeAreaProvider>
  );
}
