import { useState } from 'react';
import { View } from 'react-native';
import { addDays, dayOf, shortWeekday } from '../lib/dates';
import { saveMedicine, visitReminderTime } from '../lib/schedule';
import type { Food, Medicine, Unit, Visit, VisitReminder } from '../lib/types';
import type { ScannedMedicine } from '../lib/scan';
import { useStore } from '../store';
import { Button, C, Card, Chip, Chips, Field, ICON, PickField, Problem, RoundButton, Screen, Switch, T } from '../ui';

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
/** Accepts 1.5 and 1,5. */
const number = (s: string) => Number(s.trim().replace(',', '.'));
export const Header = ({ title, onBack }: { title: string; onBack: () => void }) => <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}><RoundButton icon={ICON.back} label="Go back without saving" onPress={onBack} /><T accessibilityRole="header" size={25} weight={800} style={{ flex: 1 }}>{title}</T></View>;

const UNITS: [Unit, string][] = [['tablet', 'Tablet'], ['capsule', 'Capsule'], ['ml', 'Syrup (ml)'], ['drop', 'Drops'], ['injection', 'Injection']];
const FOODS: [Food, string][] = [['after', 'After'], ['before', 'Before'], ['any', 'Any time']];

type MedicineFormProps = { med?: Medicine; close: () => void; saved: () => void } | { med: ScannedMedicine; close: () => void; title: string; action: string; /** Gets the result instead of saving it. */ done: (m: Omit<Medicine, 'from'>) => void };
export function MedicineForm({ med, close, ...rest }: MedicineFormProps) {
  const { change, permission, askPermission } = useStore();
  const [name, setName] = useState(med?.name ?? '');
  const [amount, setAmount] = useState(med ? String(med.amount ?? '') : '1');
  const [unit, setUnit] = useState<Unit>(med?.unit ?? 'tablet');
  const [food, setFood] = useState<Food>(med?.food ?? 'after');
  const [times, setTimes] = useState(med?.times ?? ['08:00']);
  const [certain, setCertain] = useState(!!med?.days);
  const [days, setDays] = useState(med?.days ?? []);
  const [stock, setStock] = useState(med?.stock == null ? '' : String(med.stock));
  const [remind, setRemind] = useState(med?.remind ?? true);
  const [tried, setTried] = useState(false);
  const bad = {
    name: !name.trim(), amount: !(number(amount) > 0), times: !times.length || new Set(times).size !== times.length, days: certain && !days.length,
    stock: stock.trim() !== '' && !(number(stock) >= 0),
  };
  const save = () => {
    if (Object.values(bad).some(Boolean)) return setTried(true);
    const m = { id: med?.id ?? newId(), name: name.trim(), amount: number(amount), unit, food, times, days: certain && days.length < 7 ? [...days].sort() : null, stock: stock.trim() === '' ? null : number(stock), remind };
    if ('done' in rest) return rest.done(m);
    change((d) => saveMedicine(d, m, Date.now()), `${m.name} saved`);
    if (remind && permission.alerts === 'ask') askPermission();
    rest.saved();
  };
  return (
    <Screen>
      <Header title={'done' in rest ? rest.title : med ? 'Edit medicine' : 'Add medicine'} onBack={close} />
      <Field label="Medicine name" value={name} onChangeText={setName} placeholder="For example, Metformin 500 mg" autoCapitalize="words" autoCorrect={false} error={tried && bad.name && 'Enter the medicine name.'} />
      <Chips label="Type">{UNITS.map(([k, l]) => <Chip key={k} label={l} on={unit === k} onPress={() => setUnit(k)} />)}</Chips>
      <Field label="How much each time?" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" error={tried && bad.amount && 'Enter a number above 0.'} />
      <View style={{ gap: 8 }}>
        <T weight={700}>At what times?</T>
        {times.map((t, i) => (
          <View key={i} style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <PickField tint mode="time" label={`Time ${i + 1}`} value={t} onChange={(v) => setTimes(times.map((x, j) => (j === i ? v : x)))} />
            {times.length > 1 ? <RoundButton icon={ICON.close} label={`Remove time ${i + 1}`} onPress={() => setTimes(times.filter((_, j) => j !== i))} /> : null}
          </View>
        ))}
        <Button label={times.length ? 'Add another time' : 'Add a time'} onPress={() => setTimes([...times, (times.length ? ['20:00', '13:00', '08:00', '18:00', '22:00', '06:00', '11:00', '16:00'] : ['08:00']).find((t) => !times.includes(t)) ?? '00:00'])} />
        {tried && bad.times ? <Problem>{times.length ? 'Use each time only once.' : 'Add at least one time.'}</Problem> : null}
      </View>
      <Chips label="With food?">{FOODS.map(([k, l]) => <Chip key={k} label={l} on={food === k} onPress={() => setFood(k)} />)}</Chips>
      <View style={{ gap: 8 }}>
        <Chips label="Which days?"><Chip label="Every day" on={!certain} onPress={() => setCertain(false)} /><Chip label="Certain days" on={certain} onPress={() => setCertain(true)} /></Chips>
        {certain ? <Chips>{[1, 2, 3, 4, 5, 6, 0].map((i) => <Chip key={i} label={shortWeekday(i)} on={days.includes(i)} onPress={() => setDays(days.includes(i) ? days.filter((x) => x !== i) : [...days, i])} />)}</Chips> : null}
        {tried && bad.days ? <Problem>Choose at least one day.</Problem> : null}
      </View>
      <Field label="How many do you have left? (optional)" value={stock} onChangeText={setStock} keyboardType="decimal-pad" error={tried && bad.stock && 'Enter a number, or leave this empty.'} />
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 16 }}><View style={{ flex: 1 }}><T size={17} weight={700}>Remind me</T><T color={C.soft}>Alert at each time above</T></View><Switch label="Remind me" on={remind} onPress={() => setRemind(!remind)} /></Card>
      {tried && Object.values(bad).some(Boolean) ? <Problem>Something above needs your attention.</Problem> : null}
      <Button kind="main" label={'done' in rest ? rest.action : 'Save medicine'} onPress={save} />
    </Screen>
  );
}

export function VisitForm({ visit, kind: first, close, saved }: { visit?: Visit; kind: Visit['kind']; close: () => void; saved: () => void }) {
  const { change, now, permission, askPermission } = useStore();
  const today = dayOf(now);
  const [f, setF] = useState<Visit>(() => visit ?? { id: newId(), kind: first, name: '', place: '', date: addDays(today, 1), time: '09:00', note: '', rem: ['day', 'hours'], done: false });
  const [tried, setTried] = useState(false);
  const set = (p: Partial<Visit>) => setF({ ...f, ...p });
  const test = f.kind === 'test';
  const badDate = f.date < today && !f.done && f.date !== visit?.date;
  const late = f.rem.filter((r) => visitReminderTime(f, r) <= now);
  const save = () => {
    if (!f.name.trim() || badDate) return setTried(true);
    const v = { ...f, name: f.name.trim(), place: f.place.trim(), note: f.note.trim() };
    change((d) => ({ ...d, visits: visit ? d.visits.map((x) => (x.id === v.id ? v : x)) : [...d.visits, v] }), `${v.name} saved`);
    if (v.rem.length && permission.alerts === 'ask') askPermission();
    saved();
  };
  const reminders: [VisitReminder, string][] = [['day', '1 day before'], ['hours', '2 hours before']];
  return (
    <Screen>
      <Header title={visit ? 'Edit visit' : test ? 'Add test' : 'Add appointment'} onBack={close} />
      <Chips><Chip label="Test" on={test} onPress={() => set({ kind: 'test' })} /><Chip label="Appointment" on={!test} onPress={() => set({ kind: 'appt' })} /></Chips>
      <Field label={test ? 'Which test?' : 'Who are you seeing?'} value={f.name} onChangeText={(name) => set({ name })} placeholder={test ? 'For example, blood test' : 'For example, Dr. Mehta'} error={tried && !f.name.trim() && 'Enter a name so you can recognise it.'} />
      <View style={{ gap: 8 }}>
        <T weight={700}>When?</T>
        <View style={{ flexDirection: 'row', gap: 12 }}><PickField mode="date" label="Date" value={f.date} min={today} onChange={(date) => set({ date })} /><PickField mode="time" label="Time" value={f.time} onChange={(time) => set({ time })} /></View>
        {tried && badDate ? <Problem>Choose a date from today onwards.</Problem> : null}
      </View>
      <Field label="Where? (optional)" value={f.place} onChangeText={(place) => set({ place })} placeholder="Clinic or lab" />
      <Field label="How to prepare (optional)" multiline value={f.note} onChangeText={(note) => set({ note })} placeholder={test ? 'For example, do not eat after 10 PM' : 'For example, bring your reports'} />
      <View style={{ gap: 8 }}>
        <Chips label="Remind me">{reminders.map(([k, l]) => <Chip key={k} label={l} on={f.rem.includes(k)} onPress={() => set({ rem: f.rem.includes(k) ? f.rem.filter((x) => x !== k) : [...f.rem, k] })} />)}</Chips>
        {!f.done && late.length ? <T color={C.amberInk} weight={600}>{late.length === f.rem.length ? 'This visit is too soon for the reminders you chose, so none will come.' : 'It is too late for the 1 day reminder. The 2 hour one will still come.'}</T> : null}
      </View>
      <Button kind="main" label={test ? 'Save test' : 'Save appointment'} onPress={save} />
    </Screen>
  );
}
