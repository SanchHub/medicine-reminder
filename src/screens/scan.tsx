import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Image, Pressable, View } from 'react-native';
import { clock, shortWeekday } from '../lib/dates';
import { isComplete, joined, missing, toDrafts, type Draft } from '../lib/scan';
import { canScanWithCode, getPhoto, readPhoto, sample, ScanProblem, type Photo } from '../lib/scanPhoto';
import { doseText, saveMedicine } from '../lib/schedule';
import { useStore } from '../store';
import { Button, C, Card, Field, H2, Icon, ICON, Problem, Screen, T } from '../ui';
import { Header, MedicineForm, newId } from './forms';

type Item = Draft & { checked: boolean };

function PaperPhoto({ photo }: { photo: Photo }) {
  const [large, setLarge] = useState(false);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={large ? 'Your photo. Make it smaller' : 'Your photo. Make it larger'} onPress={() => setLarge(!large)} style={{ gap: 6 }}>
      <Image source={{ uri: photo.uri }} resizeMode="contain" style={[{ width: '100%', borderRadius: 16, backgroundColor: '#EFE9EA' }, large ? { aspectRatio: photo.width / photo.height } : { height: 220 }]} />
      <T color={C.soft} style={{ textAlign: 'center' }}>{large ? 'Tap to make it smaller' : 'Tap to make it larger'}</T>
    </Pressable>
  );
}

function DraftCard({ item, toggle, edit }: { item: Item; toggle: () => void; edit: () => void }) {
  const { med: m, written, notes, unsupported, checked } = item;
  const gaps = missing(m), days = m.days?.length ? ` on ${m.days.map(shortWeekday).join(', ')}` : '';
  return (
    <Card style={{ padding: 16, gap: 10, borderWidth: 2, borderColor: checked ? C.green : C.card }}>
      <View>
        <T size={20} weight={800}>{m.name || 'Name not readable'}</T>
        {unsupported ? null : (
          <>
            {m.amount === null ? null : <T size={17}>{doseText({ ...m, amount: m.amount })}</T>}
            {m.times.length ? <T size={17} weight={600}>{m.times.map(clock).join(', ')}{days}</T> : null}
          </>
        )}
      </View>
      {written ? <View style={{ borderLeftWidth: 3, borderLeftColor: C.line, paddingLeft: 10 }}><T size={14} color={C.soft}>On the paper</T><T>{written}</T></View> : null}
      {notes.map((n) => <View key={n} style={{ backgroundColor: C.amber, borderRadius: 12, padding: 10 }}><T weight={600} color={C.amberInk}>{n}</T></View>)}
      {unsupported ? <T weight={600} color={C.amberInk}>Sanotick has no reminders for this type of medicine yet, so it will not be added.</T> : gaps.length ? (
        <><Problem>{`Fill in ${joined(gaps)}.`}</Problem><Button kind="main" label="Fill in" hint={m.name} onPress={edit} /></>
      ) : (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button grow label="Change" hint={m.name} onPress={edit} />
          <Pressable accessibilityRole="checkbox" accessibilityLabel={`${m.name} matches the paper`} accessibilityState={{ checked }} onPress={toggle} style={{ flex: 1.4, minHeight: 54, borderRadius: 16, borderWidth: 1.5, borderColor: C.green, backgroundColor: checked ? C.green : C.card, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' }}>
            {checked ? <Icon d={ICON.check} size={20} color="#FFFFFF" width={3} /> : null}
            <T size={17} weight={700} color={checked ? '#FFFFFF' : C.greenInk}>{checked ? 'Checked' : 'It matches'}</T>
          </Pressable>
        </View>
      )}
    </Card>
  );
}

/** Take a photo of a prescription, let the AI read it, and add only what the person has checked. */
export function ScanForm({ close, saved, byHand }: { close: () => void; saved: () => void; byHand: () => void }) {
  const { data, change, permission, askPermission } = useStore();
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [items, setItems] = useState<Item[] | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  const [codeMissing, setCodeMissing] = useState(false);
  /** Whether the medicines come from the sample, and not from the person's own photo. */
  const [isSample, setIsSample] = useState(false);
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  useEffect(() => {
    if (!editing) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { setEditing(null); return true; });
    return () => sub.remove();
  }, [editing]);

  const read = async (p: Photo, saved?: typeof sample) => {
    setBusy(true); setProblem(null); setPhoto(p); setIsSample(!!saved);
    try {
      const drafts = toDrafts(saved ? saved.answer : await readPhoto(p, code), data.meds, newId);
      if (!live.current) return;
      if (drafts?.length) { setItems(drafts.map((d) => ({ ...d, checked: false }))); setTried(false); }
      else setProblem(drafts ? 'No medicines were found in this photo. Try again in good light, with the whole paper in view.' : 'This does not look like a prescription. Try another photo.');
    } catch (e) {
      if (live.current) setProblem(e instanceof ScanProblem ? e.message : new ScanProblem('failed').message);
    }
    if (live.current) setBusy(false);
  };
  const start = async (from: 'camera' | 'library') => {
    setProblem(null);
    try {
      const p = await getPhoto(from);
      if (p && live.current) await read(p);
    } catch (e) { if (live.current) setProblem((e instanceof ScanProblem ? e : new ScanProblem('photo')).message); }
  };

  const current = items?.find((i) => i.med.id === editing);
  if (items && current)
    return <MedicineForm key={current.med.id} med={current.med} title="Check medicine" action="Done" close={() => setEditing(null)} done={(med) => { setItems(items.map((i) => (i === current ? { ...i, med, checked: true } : i))); setEditing(null); }} />;

  if (busy && photo)
    return (
      <Screen>
        <Header title="Scan a prescription" onBack={close} />
        <PaperPhoto photo={photo} />
        <View accessibilityLiveRegion="polite" style={{ alignItems: 'center', gap: 12, paddingVertical: 12 }}><ActivityIndicator size="large" color={C.red} /><T size={18} weight={700}>Reading your prescription</T><T color={C.soft}>This can take up to a minute.</T></View>
      </Screen>
    );

  if (items && photo) {
    const chosen = items.filter((i) => i.checked).map((i) => i.med).filter(isComplete);
    const left = items.filter((i) => !i.checked && !i.unsupported).length;
    const save = () => {
      if (!chosen.length) return setTried(true);
      change((d) => chosen.reduce((x, m) => saveMedicine(x, m, Date.now()), d), chosen.length === 1 ? `${chosen[0].name} saved` : `${chosen.length} medicines saved`);
      if (permission.alerts === 'ask' && chosen.some((m) => m.remind)) askPermission();
      saved();
    };
    return (
      <Screen>
        <Header title="Check each medicine" onBack={close} />
        <T size={17}>AI can misread a prescription. Compare each medicine with the paper. If you are not sure, ask your doctor or pharmacist.</T>
        {isSample && sample ? <Card style={{ padding: 16, backgroundColor: C.amber }}><T weight={600} color={C.amberInk}>Sample: a made-up prescription, and the answer Claude gave for it on {sample.readOn}. No AI is reading it now.</T></Card> : null}
        <PaperPhoto photo={photo} />
        <T color={C.soft}>Unless the paper gives a clock time, we use 8 AM for morning, 1 PM for afternoon, 6 PM for evening and 8 PM for night. You can change them.</T>
        {items.map((i) => <DraftCard key={i.med.id} item={i} toggle={() => setItems(items.map((x) => (x === i ? { ...x, checked: !x.checked } : x)))} edit={() => setEditing(i.med.id)} />)}
        {tried && !chosen.length ? <Problem>Mark at least one medicine as matching the paper.</Problem> : null}
        {chosen.length && left ? <T color={C.soft}>{left === 1 ? '1 medicine is not checked and will not be added.' : `${left} medicines are not checked and will not be added.`}</T> : null}
        <Button kind="main" label={chosen.length > 1 ? `Add ${chosen.length} medicines` : chosen.length ? 'Add 1 medicine' : 'Add medicines'} onPress={save} />
        <Button kind="quiet" label={isSample ? 'Start again' : 'Scan again'} onPress={() => { setItems(null); setPhoto(null); }} />
      </Screen>
    );
  }

  if (sample) {
    const withCode = (then: () => void) => () => { setCodeMissing(!code.trim()); if (code.trim()) then(); };
    return (
      <Screen>
        <Header title="Scan a prescription" onBack={close} />
        <T size={17}>{canScanWithCode ? 'AI reads a photo of a prescription and fills in the medicines and times. You check everything before it is added.' : 'In the phone app, you take a photo of a prescription, and AI fills in your medicines and times. You check everything before it is added.'}</T>
        {canScanWithCode ? <H2>Try the sample</H2> : null}
        <T size={17}>{canScanWithCode ? 'A made-up prescription, with the answer the AI gave for it earlier. No code needed.' : 'This web version has no live AI. It shows the same steps with a made-up prescription and the answer the AI gave for it.'}</T>
        <PaperPhoto photo={sample.photo} />
        <Button kind="main" label="Use this sample" onPress={() => read(sample!.photo, sample)} />
        {canScanWithCode ? (
          <Card style={{ padding: 16, gap: 14 }}>
            <View style={{ gap: 4 }}><H2>Scan your own</H2><T>For people who were given an access code. The AI reads your photo live.</T></View>
            <Field label="Access code" value={code} onChangeText={(c) => { setCode(c); setCodeMissing(false); }} autoCapitalize="none" autoCorrect={false} autoComplete="off" error={codeMissing && 'Enter the access code first.'} />
            <T color={C.soft}>Please use a made-up prescription, or cover names and addresses. Your photo goes over the internet to Claude, an AI service made by Anthropic, which may keep it for up to 30 days. Sanotick does not keep it.</T>
            {problem ? <Problem>{problem}</Problem> : null}
            <Button kind="main" label="Choose a photo" onPress={withCode(() => start('library'))} />
            {problem && photo && !isSample ? <Button label="Try the same photo again" onPress={withCode(() => read(photo))} /> : null}
          </Card>
        ) : null}
        <Button kind="quiet" label="Type a medicine in instead" onPress={byHand} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Header title="Scan a prescription" onBack={close} />
      <T size={17}>Take a photo, and AI fills in your medicines and times. You check everything before it is added.</T>
      {problem ? <Card style={{ padding: 16 }}><Problem>{problem}</Problem></Card> : null}
      <Button kind="main" label="Take a photo" onPress={() => start('camera')} />
      <Button label="Choose a photo" onPress={() => start('library')} />
      {problem && photo ? <Button label="Try the same photo again" onPress={() => read(photo)} /> : null}
      <Button kind="quiet" label="Type it in instead" onPress={byHand} />
      <Card style={{ padding: 16, gap: 6 }}><T weight={700}>Where your photo goes</T><T color={C.soft}>It is sent over the internet to Claude, an AI service made by Anthropic, to be read. Sanotick does not keep it. You can cover names and addresses first.</T></Card>
    </Screen>
  );
}
