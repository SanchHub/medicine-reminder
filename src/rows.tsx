import { Pressable, View } from 'react-native';
import { clock, dayOf, relativeDay } from './lib/dates';
import { doseText, visitTime } from './lib/schedule';
import type { Dose, Status, Visit } from './lib/types';
import { useStore } from './store';
import { Bubble, C, Card, H2, Icon, ICON, T } from './ui';

const LOOK: Record<Status, { ink: string; tint: string; ring: string; fill: string; mark: string; glyph: string }> = {
  taken: { ink: C.greenInk, tint: C.mint, ring: C.green, fill: C.green, mark: '#FFFFFF', glyph: ICON.check },
  due: { ink: C.red, tint: C.peach, ring: C.red, fill: '#FFFFFF', mark: '#FFFFFF', glyph: ICON.check },
  snoozed: { ink: C.red, tint: C.peach, ring: C.red, fill: '#FFFFFF', mark: '#FFFFFF', glyph: ICON.check },
  unmarked: { ink: C.amberInk, tint: C.amber, ring: '#A65A00', fill: C.amber, mark: C.amberInk, glyph: ICON.query },
  missed: { ink: C.amberInk, tint: C.amber, ring: '#A65A00', fill: C.amber, mark: C.amberInk, glyph: ICON.query },
  skipped: { ink: '#5E4C50', tint: '#EFE9EA', ring: '#8A777B', fill: '#EFE9EA', mark: '#5E4C50', glyph: ICON.dash },
  later: { ink: '#5E4C50', tint: '#F3EEEF', ring: C.field, fill: '#FFFFFF', mark: '#FFFFFF', glyph: ICON.check },
};
export function statusText(d: Dose, alertsOn = true): string {
  switch (d.status) {
    case 'taken': return `Taken at ${clock(d.at!)}${dayOf(d.at!) === d.date ? '' : ', the next day'}`;
    case 'due': return 'Due now';
    case 'snoozed': return `Reminding again at ${clock(d.at!)}`;
    case 'unmarked': return 'Did you take it?';
    case 'missed': return 'Not marked as taken';
    case 'skipped': return 'Skipped';
    case 'later': return d.remind && alertsOn ? 'Reminder set' : 'Reminder off';
  }
}

function DoseRow({ dose, open }: { dose: Dose; open: (d: Dose) => void }) {
  const { take, permission } = useStore();
  const L = LOOK[dose.status], status = statusText(dose, permission.alerts === 'on');
  const quick = dose.status === 'due' || dose.status === 'snoozed';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingLeft: 14, paddingRight: 8 }}>
      <Pressable accessibilityRole="button" accessibilityHint="Opens this dose" onPress={() => open(dose)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Bubble icon={ICON.pill} color={L.ink} bg={L.tint} />
        <View style={{ flex: 1 }}>
          <T size={18} weight={700}>{dose.name}</T>
          <T color={C.soft}>{doseText(dose)}</T>
          <T weight={600} color={L.ink}>{status}</T>
        </View>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={quick ? `Mark ${dose.name} as taken` : `${dose.name}: ${status}. Open`} onPress={() => (quick ? take([dose]) : open(dose))} style={{ width: 54, height: 54, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: 38, height: 38, borderRadius: 19, borderWidth: 2.5, borderColor: L.ring, backgroundColor: L.fill, alignItems: 'center', justifyContent: 'center' }}><Icon d={L.glyph} color={L.mark} size={22} width={3} /></View>
      </Pressable>
    </View>
  );
}
export function DoseGroups({ doses, open }: { doses: Dose[]; open: (d: Dose) => void }) {
  const times = [...new Set(doses.map((d) => d.time))];
  return times.map((t) => (
    <View key={t} style={{ gap: 8 }}><H2>{clock(t)}</H2><Card>{doses.filter((d) => d.time === t).map((d) => <DoseRow key={d.key} dose={d} open={open} />)}</Card></View>
  ));
}

export function LinkCard({ icon, tint, ink, title, line, lineInk, last, onPress }: { icon: string; tint: string; ink: string; title: string; line: string; lineInk?: string; last?: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => pressed && { opacity: 0.75 }}>
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 }}>
        <Bubble icon={icon} color={ink} bg={tint} />
        <View style={{ flex: 1 }}>
          <T size={18} weight={700}>{title}</T>
          <T weight={lineInk ? 600 : 400} color={lineInk ?? C.soft}>{line}</T>
          {last ? <T color={C.soft}>{last}</T> : null}
        </View>
        <Icon d={ICON.next} size={20} color={C.soft} />
      </Card>
    </Pressable>
  );
}
export const visitWhen = (v: Visit, now: number) => `${relativeDay(v.date, dayOf(now))}, ${clock(v.time)}`;
export function VisitCard({ visit, open }: { visit: Visit; open: (v: Visit) => void }) {
  const { now } = useStore();
  const past = !visit.done && visitTime(visit) + 2 * 3_600_000 < now;
  return <LinkCard icon={visit.kind === 'test' ? ICON.test : ICON.appt} tint={past ? C.amber : C.violet} ink={past ? C.amberInk : C.violetInk} title={visit.name} line={visitWhen(visit, now)} lineInk={past ? C.amberInk : C.violetInk} last={past ? 'Did you go?' : visit.place} onPress={() => open(visit)} />;
}
