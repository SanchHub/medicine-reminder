import { useEffect, useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import { clock, dayOf, longDay, relativeDay, shortWeekday } from '../lib/dates';
import { ownSound, RING_AGAIN, sendTest, silence } from '../lib/notify';
import { isLoud, nextAlert } from '../lib/plan';
import { canScan } from '../lib/scanPhoto';
import { doseText, findDose } from '../lib/schedule';
import type { Dose, DoseRef, Medicine, Visit } from '../lib/types';
import { LinkCard, visitWhen } from '../rows';
import { useStore } from '../store';
import { Button, C, Card, H1, ICON, Screen, Section, Sheet, Switch, T } from '../ui';
import { RelativeCard } from './relative';
import { AlertBanner, supplyText } from './tabs';

export function AddSheet({ close, add }: { close: () => void; add: (k: 'scan' | 'med' | 'test' | 'appt') => void }) {
  return (
    <Sheet title="What do you want to add?" detail="We will remind you when it is time." onClose={close}>
      {canScan ? <LinkCard icon={ICON.camera} tint={C.peach} ink={C.red} title="Scan a prescription" line="AI fills it in, you check it" onPress={() => add('scan')} /> : null}
      <LinkCard icon={ICON.pill} tint={C.peach} ink={C.red} title="Medicine" line="Tablets, syrup, drops, injections" onPress={() => add('med')} />
      <LinkCard icon={ICON.test} tint={C.violet} ink={C.violetInk} title="Test" line="Blood work, scans, check-ups" onPress={() => add('test')} />
      <LinkCard icon={ICON.appt} tint={C.violet} ink={C.violetInk} title="Appointment" line="Doctor or clinic visits" onPress={() => add('appt')} />
    </Sheet>
  );
}

export function DoseSheet({ dose: d, close }: { dose: Dose; close: () => void }) {
  const { take, skip, snooze, clearMark, now } = useStore();
  const then = (f: () => void) => () => { f(); close(); };
  const day = relativeDay(d.date, dayOf(now)), future = d.date > dayOf(now);
  const message = {
    taken: `You took this at ${d.at ? clock(d.at) : ''}. No need to take it again.`, due: 'It is time to take this.', snoozed: `We will remind you again at ${d.at ? clock(d.at) : ''}.`,
    unmarked: `This was due at ${clock(d.time)} and is not marked. Did you take it?`, missed: 'This dose was not marked. Did you take it?', skipped: 'You skipped this dose.', later: `Not due until ${clock(d.time)}${future ? `, ${day}` : ''}.`,
  }[d.status];
  const asking = d.status === 'unmarked' || d.status === 'missed', due = d.status === 'due' || d.status === 'snoozed';
  return (
    <Sheet title={d.name} detail={`${doseText(d)}, ${clock(d.time)}${day === 'Today' ? '' : `, ${day}`}`} onClose={close}>
      <T size={17}>{message}</T>
      {asking ? <Button kind="main" label="Yes, I took it on time" onPress={then(() => take([d], d.due))} /> : null}
      {d.status === 'unmarked' ? <Button label="I took it just now" onPress={then(() => take([d]))} /> : null}
      {due ? <Button kind="main" label="I took it" onPress={then(() => take([d]))} /> : null}
      {d.status === 'due' ? <Button label="Remind me in 10 minutes" onPress={then(() => snooze([d]))} /> : null}
      {d.status === 'later' && !future ? <Button label="I already took it" onPress={then(() => take([d]))} /> : null}
      {d.status !== 'taken' && d.status !== 'skipped' && !future ? <Button kind={asking ? 'plain' : 'quiet'} label={asking ? 'No, I did not take it' : 'Skip this dose'} onPress={then(() => skip([d]))} /> : null}
      {d.status === 'taken' || d.status === 'skipped' ? <Button label="Remove this mark" onPress={then(() => clearMark(d))} /> : null}
    </Sheet>
  );
}

const Fact = ({ label, value }: { label: string; value: string }) => <View><T color={C.soft}>{label}</T><T size={17} weight={600}>{value}</T></View>;

export function MedicineSheet({ med: m, close, edit }: { med: Medicine; close: () => void; edit: () => void }) {
  const { change } = useStore();
  const [sure, setSure] = useState(false);
  return (
    <Sheet title={m.name} detail={doseText(m)} onClose={close}>
      <Card style={{ padding: 16, gap: 12 }}>
        <Fact label="Times" value={m.times.map(clock).join(', ')} />
        <Fact label="Days" value={m.days ? m.days.map(shortWeekday).join(', ') : 'Every day'} />
        <Fact label="Supply" value={supplyText(m)} />
        <View style={{ flexDirection: 'row', alignItems: 'center' }}><View style={{ flex: 1 }}><Fact label="Reminders" value={m.remind ? 'On' : 'Off'} /></View><Switch label={`Reminders for ${m.name}`} on={m.remind} onPress={() => change((d) => ({ ...d, meds: d.meds.map((x) => (x.id === m.id ? { ...x, remind: !x.remind } : x)) }))} /></View>
      </Card>
      {sure ? (
        <><T size={17}>Remove {m.name}? Its reminders stop. Your past record is kept.</T><Button kind="main" label="Remove medicine" onPress={() => { change((d) => ({ ...d, meds: d.meds.filter((x) => x.id !== m.id) }), `${m.name} removed`); close(); }} /><Button label="Keep it" onPress={() => setSure(false)} /></>
      ) : <><Button kind="main" label="Edit" onPress={edit} /><Button kind="quiet" label="Remove medicine" onPress={() => setSure(true)} /></>}
    </Sheet>
  );
}

export function VisitSheet({ visit: v, close, edit }: { visit: Visit; close: () => void; edit: () => void }) {
  const { change, now } = useStore();
  const [sure, setSure] = useState(false);
  const rem = [v.rem.includes('day') && '1 day before', v.rem.includes('hours') && '2 hours before'].filter(Boolean).join(' and ');
  return (
    <Sheet title={v.name} detail={v.kind === 'test' ? 'Test' : 'Appointment'} onClose={close}>
      <Card style={{ padding: 16, gap: 12 }}>
        <Fact label="When" value={visitWhen(v, now)} />
        {v.place ? <Fact label="Where" value={v.place} /> : null}
        {v.note ? <Fact label="How to prepare" value={v.note} /> : null}
        {v.done ? null : <Fact label="Reminder" value={rem || 'None'} />}
      </Card>
      {sure ? (
        <><T size={17}>Remove {v.name}?</T><Button kind="main" label="Remove visit" onPress={() => { change((d) => ({ ...d, visits: d.visits.filter((x) => x.id !== v.id) }), `${v.name} removed`); close(); }} /><Button label="Keep it" onPress={() => setSure(false)} /></>
      ) : (
        <>
          <Button kind="main" label={v.done ? 'Move back to upcoming' : 'Mark as done'} onPress={() => { change((d) => ({ ...d, visits: d.visits.map((x) => (x.id === v.id ? { ...x, done: !x.done } : x)) }), v.done ? 'Moved back to upcoming' : `${v.name} marked as done`); close(); }} />
          <Button label="Edit" onPress={edit} /><Button kind="quiet" label="Remove visit" onPress={() => setSure(true)} />
        </>
      )}
    </Sheet>
  );
}

const web = Platform.OS === 'web';
/** Whether reminders work on this phone, and a way to try one. */
export function RemindersSheet({ close, relative }: { close: () => void; relative: () => void }) {
  const { data, now, permission, change } = useStore();
  const loud = isLoud(data);
  const [sent, setSent] = useState(false);
  useEffect(() => silence, []);
  const next = nextAlert(data, now), on = permission.alerts === 'on';
  return (
    <Sheet title="Reminders" onClose={close}>
      <AlertBanner />
      {on && permission.exact ? <Card style={{ padding: 16, backgroundColor: C.mint }}><T size={18} weight={700}>Reminders are on</T><T>{next ? `Next: ${relativeDay(dayOf(next.at), dayOf(now))} at ${clock(next.at)}` : 'Nothing to remind you about yet.'}</T></Card> : null}
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 }}>
        <View style={{ flex: 1 }}><T size={17} weight={700}>Loud alarm</T><T color={C.soft}>{`${ownSound ? 'A long alarm' : 'Your phone’s own sound'}, up to ${RING_AGAIN + 1} times, a minute apart, until you mark the dose.`}</T></View>
        <Switch label="Loud alarm" on={loud} onPress={() => change((d) => ({ ...d, loud: !isLoud(d) }))} />
      </Card>
      {loud ? <T color={C.soft}>{web ? 'Keep the sound on, on this computer or phone.' : Platform.OS === 'ios' ? 'To make it louder, open the iPhone’s Settings, then Sounds & Haptics, and raise the ringtone volume. Keep Silent Mode off.' : 'It follows your phone’s alarm volume, not the ringer volume.'}</T> : null}
      <T size={17}>We remind you when a dose is due, and once more after 30 minutes if it is not marked. {web ? 'In this web version, that works only while this page is open. The phone app reminds you even when it is closed.' : 'Reminders work without internet.'}</T>
      <RelativeCard open={relative} />
      {web ? <Button label="Play the alarm" onPress={() => sendTest(loud)} /> : on ? <Button label={sent ? 'Sent. It comes in 10 seconds' : 'Send a test reminder'} onPress={() => { setSent(true); sendTest(loud).catch(() => setSent(false)); setTimeout(() => setSent(false), 12_000); }} /> : null}
      {web ? null : <Button kind="quiet" label="Open phone settings" onPress={() => Linking.openSettings()} />}
    </Sheet>
  );
}

/** Shown after a reminder is tapped. */
export function Ringing({ refs }: { refs: DoseRef[] }) {
  const { data, now, take, snooze, skip, stopRinging } = useStore();
  const doses = refs.map((r) => findDose(data, r, now)).filter((d): d is Dose => !!d && d.status !== 'taken' && d.status !== 'skipped');
  const many = doses.length > 1, then = (f: () => void) => () => { f(); stopRinging(); };
  if (!doses.length) return <Screen brand><H1>All done</H1><T size={17}>These medicines are already marked.</T><Button kind="main" label="Back to today" onPress={stopRinging} /></Screen>;
  return (
    <Screen brand>
      <View><T color={C.soft}>{longDay(doses[0].date)}, {clock(doses[0].time)}</T><H1>{many ? 'Time for your medicines' : 'Time for your medicine'}</H1></View>
      <Section title={many ? `${doses.length} to take` : 'Take now'}>
        {doses.map((d) => <Card key={d.key} style={{ padding: 18, gap: 10 }}><T size={24} weight={800}>{d.name}</T><T size={18}>{doseText(d)}</T>{many ? <Button label="I took this one" onPress={() => take([d])} /> : null}</Card>)}
      </Section>
      <Button kind="main" label={many ? 'I took all' : 'I took it'} onPress={then(() => take(doses))} />
      <Button label="In 10 minutes" onPress={then(() => snooze(doses))} />
      <Button label={many ? 'Skip all' : 'Skip'} onPress={then(() => skip(doses))} />
      <Button kind="quiet" label="Decide later" onPress={stopRinging} />
    </Screen>
  );
}
