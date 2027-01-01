import { useState } from 'react';
import { Linking, Platform, Pressable, View } from 'react-native';
import { addDays, clock, dayOf, longDay, monthYear, shortWeekday, toDate, weekday } from '../lib/dates';
import { canScan } from '../lib/scanPhoto';
import { byTime, daysLeft, doseText, quantity } from '../lib/schedule';
import type { Dose, Medicine, Visit } from '../lib/types';
import { DoseGroups, LinkCard, VisitCard } from '../rows';
import { useStore } from '../store';
import { RelativeCard } from './relative';
import { Button, C, Card, Chip, Chips, H1, H2, ICON, RoundButton, Screen, Section, T } from '../ui';

type Open = { dose: (d: Dose) => void; visit: (v: Visit) => void; med: (m: Medicine) => void; add: (kind: 'scan' | 'med' | 'test' | 'appt') => void; reminders: () => void; relative: () => void };

export function AlertBanner() {
  const { permission, data, askPermission, askExact } = useStore();
  if (!data.meds.length && !data.visits.length) return null;
  const off = permission.alerts !== 'on';
  if (!off && permission.exact) return null;
  return (
    <Card style={{ padding: 16, gap: 10, backgroundColor: C.amber }}>
      <T size={18} weight={700}>{off ? 'Reminders are off' : 'Reminders may come late'}</T>
      <T>{off ? 'Allow notifications so we can remind you.' : 'Allow alarms so that reminders come exactly on time.'}</T>
      <Button kind="main" label={off ? (permission.alerts === 'ask' ? 'Turn on reminders' : 'Open phone settings') : 'Allow alarms'} onPress={() => (off ? (permission.alerts === 'ask' ? askPermission() : Linking.openSettings()) : askExact())} />
    </Card>
  );
}

function Hero({ doses, yesterday }: { doses: Dose[]; yesterday: Dose[] }) {
  const { take, snooze, skip } = useStore();
  const due = doses.filter((d) => d.status === 'due'), snoozed = doses.find((d) => d.status === 'snoozed');
  const next = doses.find((d) => d.status === 'later');
  const check = doses.find((d) => d.status === 'unmarked') ?? [...yesterday].reverse().find((d) => d.status === 'missed');
  // Medicines due at the same time are answered together.
  const now = due.length ? due.filter((d) => d.time === due[0].time) : snoozed ? [snoozed] : [];
  let v: { bg: string; ink: string; kicker: string; title: string; sub: string; yes?: [string, () => void]; no?: [string, () => void] };
  if (now.length) {
    const one = now.length === 1, d = now[0], isDue = d.status === 'due';
    v = { bg: C.peach, ink: C.redInk, kicker: isDue ? `Due now, ${clock(d.time)}` : `Reminding again at ${clock(d.at!)}`, title: one ? d.name : `${now.length} medicines`, sub: one ? `Take ${doseText(d)}` : now.map((x) => `${x.name}: ${doseText(x)}`).join('\n'),
      yes: [one ? 'I took it' : 'I took all', () => take(now)], no: isDue ? ['Snooze', () => snooze(now)] : ['Skip', () => skip(now)] };
  } else if (check) {
    const old = check.status === 'missed';
    v = { bg: C.amber, ink: C.amberInk, kicker: `One to check, ${old ? 'yesterday ' : ''}${clock(check.time)}`, title: `Did you take ${check.name}?`, sub: `It was due ${old ? 'yesterday' : 'earlier today'} and is not marked.`, yes: ['Yes, I took it', () => take([check], check.due)], no: ['No', () => skip([check])] };
  } else if (doses.length) {
    v = { bg: C.mint, ink: C.greenInk, kicker: next ? 'You are up to date' : 'Finished for today', title: next ? `Next at ${clock(next.time)}` : 'Nothing left to take', sub: next ? `${next.name}, ${doseText(next)}` : 'See you tomorrow.' };
  } else return null;
  return (
    <View style={{ backgroundColor: v.bg, borderRadius: 24, padding: 20, gap: 14 }}>
      <View style={{ gap: 4 }}><T weight={700} color={v.ink}>{v.kicker}</T><T size={27} weight={800} style={{ lineHeight: 33 }}>{v.title}</T><T size={17}>{v.sub}</T></View>
      {v.yes && v.no ? <View style={{ flexDirection: 'row', gap: 10 }}><Button grow kind="main" label={v.yes[0]} onPress={v.yes[1]} /><Button label={v.no[0]} onPress={v.no[1]} /></View> : null}
    </View>
  );
}

export function Today({ open }: { open: Open }) {
  const { data, now, dosesOn, problem } = useStore();
  const today = dayOf(now), doses = dosesOn(today), taken = doses.filter((d) => d.status === 'taken').length;
  const soon = data.visits.filter((v) => !v.done && v.date >= today && v.date <= addDays(today, 7)).sort(byTime).slice(0, 3);
  const empty = !data.meds.length && !data.visits.length && !doses.length;
  return (
    <Screen brand>
      <View style={{ flexDirection: 'row', gap: 12 }}><View style={{ flex: 1 }}><T color={C.soft}>{longDay(today)}</T><H1>Today</H1></View><RoundButton icon={ICON.bell} label="Reminder settings" onPress={open.reminders} /></View>
      {problem ? <Card style={{ padding: 16, backgroundColor: C.amber }}><T weight={600}>{problem}</T></Card> : null}
      <AlertBanner />
      {empty ? (
        <View style={{ backgroundColor: C.peach, borderRadius: 24, padding: 20, gap: 14 }}>
          <View style={{ gap: 4 }}><T size={27} weight={800} style={{ lineHeight: 33 }}>Add your first medicine</T><T size={17}>Tell us what you take and when. We will remind you, and keep track of whether you took it.</T></View>
          <Button kind="main" label="Add medicine" onPress={() => open.add('med')} />
          {canScan ? <Button label="Scan a prescription" onPress={() => open.add('scan')} /> : null}
          <View style={{ flexDirection: 'row', gap: 10 }}><Button grow label="Add test" onPress={() => open.add('test')} /><Button grow label="Add appointment" onPress={() => open.add('appt')} /></View>
        </View>
      ) : null}
      <Hero doses={doses} yesterday={dosesOn(addDays(today, -1))} />
      {doses.length ? (
        <View style={{ gap: 8 }}>
          <T size={17} weight={700}>{taken} of {doses.length} taken today</T>
          <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ flexDirection: 'row', gap: 5 }}>
            {doses.map((d) => <View key={d.key} style={{ flex: 1, height: 10, borderRadius: 5, backgroundColor: d.status === 'taken' ? C.green : d.status === 'unmarked' ? '#D98A1F' : '#DDD3D5' }} />)}
          </View>
        </View>
      ) : null}
      {!empty && !doses.length ? <T color={C.soft}>No medicines today.</T> : null}
      <DoseGroups doses={doses} open={open.dose} />
      {soon.length ? <Section title="Coming up">{soon.map((v) => <VisitCard key={v.id} visit={v} open={open.visit} />)}</Section> : null}
      {Platform.OS === 'web' ? <T size={14} color={C.soft}>This is the web version. Your medicines are saved only in this browser, and reminders ring only while this page is open.</T> : null}
    </Screen>
  );
}

const PARTS = [['all', 'All day'], ['morning', 'Morning'], ['afternoon', 'Afternoon'], ['evening', 'Evening']] as const;
const partOf = (t: string) => (t < '12:00' ? 'morning' : t < '17:00' ? 'afternoon' : 'evening');
export function Week({ open }: { open: Open }) {
  const { data, now, dosesOn } = useStore();
  const today = dayOf(now);
  const [back, setBack] = useState(0);
  const [chosen, setChosen] = useState<string | null>(null);
  const [part, setPart] = useState<(typeof PARTS)[number][0]>('all');
  const day = chosen ?? today;
  const days = [-4, -3, -2, -1, 0, 1, 2].map((i) => addDays(today, i - back * 7));
  const move = (n: number) => { setBack(back + n); setChosen(back + n ? addDays(day, -7 * n) : null); };
  const list = dosesOn(day), shown = list.filter((d) => part === 'all' || partOf(d.time) === part);
  const visits = data.visits.filter((v) => v.date === day).sort(byTime);
  const count = (d: string) => { const ds = dosesOn(d); return ds.length ? `${ds.filter((x) => x.status === 'taken').length}/${ds.length}` : '–'; };
  return (
    <Screen brand>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}><View style={{ flex: 1 }}><T color={C.soft}>{monthYear(day)}</T><H1>Week</H1></View><RoundButton icon={ICON.prev} label="Earlier week" onPress={() => move(1)} /><RoundButton icon={ICON.next} label="Later week" disabled={back === 0} onPress={() => move(-1)} /></View>
      <View style={{ flexDirection: 'row', gap: 4, marginHorizontal: -8 }}>
        {days.map((d) => {
          const on = d === day, fg = on ? '#FFFFFF' : C.ink, n = d > today ? '–' : count(d);
          return (
            <Pressable key={d} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${longDay(d)}${n === '–' ? '' : `, ${n.replace('/', ' of ')} taken`}`} onPress={() => setChosen(d)} style={{ flex: 1, paddingVertical: 10, borderRadius: 16, alignItems: 'center', gap: 4, backgroundColor: on ? C.red : d === today ? C.peach : 'transparent' }}>
              <T size={15} weight={600} color={fg} maxFontSizeMultiplier={1.2}>{shortWeekday(weekday(d))}</T><T size={21} weight={800} color={fg} maxFontSizeMultiplier={1.2}>{toDate(d).getDate()}</T><T size={15} weight={700} color={fg} maxFontSizeMultiplier={1.2}>{n}</T>
            </Pressable>
          );
        })}
      </View>
      <View><H2>{day === today ? 'Today' : longDay(day)}</H2>{list.length ? <T color={C.soft}>{day > today ? `${list.length} ${list.length === 1 ? 'dose' : 'doses'} planned` : `${list.filter((d) => d.status === 'taken').length} of ${list.length} taken`}</T> : null}</View>
      <Chips>{PARTS.map(([k, l]) => <Chip key={k} label={l} on={part === k} onPress={() => setPart(k)} />)}</Chips>
      {part === 'all' && visits.length ? <Section title="Tests and appointments">{visits.map((v) => <VisitCard key={v.id} visit={v} open={open.visit} />)}</Section> : null}
      <DoseGroups doses={shown} open={open.dose} />
      {!shown.length ? <T color={C.soft}>{list.length ? 'No medicines at this time of day.' : 'No medicines on this day.'}</T> : null}
    </Screen>
  );
}

export function Visits({ open }: { open: Open }) {
  const { data } = useStore();
  const [kind, setKind] = useState<'all' | Visit['kind']>('all');
  const list = data.visits.filter((v) => kind === 'all' || v.kind === kind).sort(byTime);
  const coming = list.filter((v) => !v.done), done = list.filter((v) => v.done).reverse();
  return (
    <Screen brand>
      <View><H1>Visits</H1><T color={C.soft}>Tests and doctor's appointments</T></View>
      <Chips>{([['all', 'All'], ['test', 'Tests'], ['appt', 'Appointments']] as const).map(([k, l]) => <Chip key={k} label={l} on={kind === k} onPress={() => setKind(k)} />)}</Chips>
      {coming.length ? coming.map((v) => <VisitCard key={v.id} visit={v} open={open.visit} />) : <Card style={{ padding: 20, gap: 4 }}><T size={18} weight={700}>Nothing coming up here</T><T color={C.soft}>Add a visit and we will remind you before it.</T></Card>}
      <View style={{ flexDirection: 'row', gap: 10 }}><Button grow label="Add test" onPress={() => open.add('test')} /><Button grow label="Add appointment" onPress={() => open.add('appt')} /></View>
      {done.length ? <Section title="Done">{done.map((v) => <VisitCard key={v.id} visit={v} open={open.visit} />)}</Section> : null}
    </Screen>
  );
}

export const supplyText = (m: Medicine) => {
  const days = daysLeft(m);
  return days === null ? 'Supply not tracked' : `${quantity(m.stock!, m.unit)} left${days <= 5 ? '. Refill soon' : ''}`;
};
export function Medicines({ open }: { open: Open }) {
  const { data } = useStore();
  const n = data.meds.length;
  return (
    <Screen brand>
      <View><H1>Medicines</H1><T color={C.soft}>{n === 0 ? 'Nothing added yet' : n === 1 ? '1 medicine' : `${n} medicines`}</T></View>
      {data.meds.map((m) => <LinkCard key={m.id} icon={ICON.pill} tint={C.peach} ink={C.red} title={m.name} line={`${m.times.map(clock).join(', ')}${m.days ? ` on ${m.days.map(shortWeekday).join(', ')}` : ''}`} last={supplyText(m)} onPress={() => open.med(m)} />)}
      <Button kind="main" label="Add medicine" onPress={() => open.add('med')} />
      {canScan ? <Button label="Scan a prescription" onPress={() => open.add('scan')} /> : null}
      <RelativeCard open={open.relative} />
    </Screen>
  );
}
