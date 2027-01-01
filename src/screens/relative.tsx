import { useState } from 'react';
import { Platform, View } from 'react-native';
import { useAccount, type Profile } from '../account';
import { clock, dayOf, longDay, relativeDay } from '../lib/dates';
import { useStore } from '../store';
import { Button, C, Card, Chip, Chips, Field, ICON, Problem, Screen, Switch, T } from '../ui';
import { LinkCard } from '../rows';
import { Header } from './forms';

const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim());
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const RELATIONS = ['Wife', 'Husband', 'Son', 'Daughter', 'Mother', 'Father', 'Brother', 'Sister', 'Friend'];

/** The way in, on Medicines and under the bell. */
export function RelativeCard({ open }: { open: () => void }) {
  const { account } = useAccount();
  const p = account?.profile, bad = !!p?.on && !!account?.stopped;
  const line = !p?.on ? 'If nothing is ticked for 3 days, you and a relative get an email' : bad ? `${p.relative.name} stopped the emails` : `On. A copy goes to ${p.relative.name}`;
  return <LinkCard icon={ICON.mail} tint={bad ? C.amber : p?.on ? C.mint : C.violet} ink={bad ? C.amberInk : p?.on ? C.greenInk : C.violetInk} title="Email a relative" line={line} onPress={open} />;
}

/** Runs one request at a time, and shows what went wrong next to the button. */
function useTask() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true); setProblem(null);
    try { await work(); } catch (e) { setProblem((e as Error).message); } finally { setBusy(false); }
  };
  return { busy, problem, run };
}

export function RelativeForm({ close }: { close: () => void }) {
  const { account } = useAccount();
  return (
    <Screen>
      <Header title="Email a relative" onBack={close} />
      {account === undefined ? null : account ? <Details key={account.token} /> : <SignIn />}
    </Screen>
  );
}

function SignIn() {
  const { askCode, signIn, behind } = useAccount();
  const { busy, problem, run } = useTask();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const ask = () => { if (!isEmail(email)) return setTried(true); run(async () => { await askCode(email); setSentTo(email.trim()); setCode(''); setTried(false); }); };
  const enter = () => { if (code.replace(/\D/g, '').length !== 6) return setTried(true); run(() => signIn(sentTo!, code)); };
  if (sentTo) return (
    <>
      <T size={17}>We sent a code to {sentTo}. It can take a minute. Look in your spam folder too.</T>
      <Field label="6-digit code" value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={10} autoComplete="one-time-code" textContentType="oneTimeCode" onSubmitEditing={enter} error={tried && code.replace(/\D/g, '').length !== 6 && 'Enter the 6 numbers from the email.'} />
      {problem ? <Problem>{problem}</Problem> : null}
      <Button kind="main" label={busy ? 'One moment' : 'Sign in'} onPress={enter} />
      <Button label="Send a new code" onPress={ask} />
      <Button kind="quiet" label="Use another email address" onPress={() => { setSentTo(null); setTried(false); }} />
    </>
  );
  return (
    <>
      {behind ? <Card style={{ padding: 16, backgroundColor: C.amber }}><T weight={600}>{behind}</T></Card> : null}
      <T size={17}>If no medicine is ticked for 3 days in a row, Sanotick emails you, with a copy to a relative you choose.</T>
      <T size={17}>First, sign in with your own email address. There is no password. We send you a code.</T>
      <Field label="Your email address" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="emailAddress" onSubmitEditing={ask} error={tried && !isEmail(email) && 'Enter your email address.'} />
      {problem ? <Problem>{problem}</Problem> : null}
      <Button kind="main" label={busy ? 'Sending' : 'Send me a code'} onPress={ask} />
      <T color={C.soft}>Sanotick keeps your email address, the names you enter and the dates without a tick on its server. The names of your medicines stay on this {Platform.OS === 'web' ? 'device' : 'phone'}.</T>
    </>
  );
}

function Details() {
  const { account, watch, behind, save, sendTest, signOut, remove } = useAccount();
  const { now } = useStore();
  const { busy, problem, run } = useTask();
  const after = useTask();
  const saved = account!.profile, r = saved?.relative;
  const [name, setName] = useState(saved?.name ?? '');
  const [rName, setRName] = useState(r?.name ?? '');
  const [relation, setRelation] = useState(r?.relation ?? '');
  const [other, setOther] = useState(!!r && !RELATIONS.includes(r.relation));
  const [rEmail, setREmail] = useState(r?.email ?? '');
  const [on, setOn] = useState(saved?.on || !saved);
  const [tried, setTried] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const bad = {
    name: !name.trim() && 'Enter your name, so that your relative knows who it is about.', rName: !rName.trim() && 'Enter your relative’s name.', relation: !relation.trim() && 'Choose who this is to you.',
    rEmail: !isEmail(rEmail) ? 'Enter your relative’s email address.' : same(rEmail, account!.email) && 'This is your own address. Enter your relative’s.',
  };
  const next: Profile = { name: name.trim(), relative: { name: rName.trim(), relation: relation.trim(), email: rEmail.trim().toLowerCase() }, on };
  const changed = JSON.stringify(next) !== JSON.stringify(saved && { name: saved.name, relative: { name: saved.relative.name, relation: saved.relative.relation, email: saved.relative.email }, on: saved.on });
  const submit = () => { if (Object.values(bad).some(Boolean)) return setTried(true); setNote(null); run(async () => { await save(next); setTried(false); setNote('Saved'); }); };
  const day = watch && dayOf(watch.at), late = watch && watch.at <= now, sentLast = late && (account!.sentAt ?? 0) >= watch.at;
  return (
    <>
      {saved?.on ? (
        <Card style={{ padding: 16, gap: 4, backgroundColor: behind || account!.stopped ? C.amber : C.mint }}>
          <T size={18} weight={700}>{behind ? 'Your latest ticks are not sent yet' : sentLast ? 'An email was sent' : 'The emails are on'}</T>
          <T>{behind ? `${behind} Sanotick keeps trying while it is open.`
            : sentLast ? `It went out on ${longDay(dayOf(account!.sentAt!))}. Tick a medicine to start the count again.`
            : late ? 'Nothing was ticked for 3 days, so the email goes out now.'
            : watch ? `If you tick nothing before then, the email goes out ${relativeDay(day!, dayOf(now)) === 'Tomorrow' ? 'tomorrow' : `on ${longDay(day!)}`} at ${clock(watch.at)}.`
            : 'Add a medicine first. Days without medicines are not counted.'}</T>
          {account!.stopped ? <T weight={600}>{saved.relative.name} asked not to get these emails, so only you will get them. You can choose someone else.</T> : null}
        </Card>
      ) : null}
      <Field label="Your name" value={name} onChangeText={setName} maxLength={40} autoCapitalize="words" autoComplete="name" error={tried && bad.name} />
      <Field label="Relative’s name" value={rName} onChangeText={setRName} maxLength={40} autoCapitalize="words" autoComplete="off" error={tried && bad.rName} />
      <View style={{ gap: 8 }}>
        <Chips label="Who are they to you?">{[...RELATIONS, 'Other'].map((x) => <Chip key={x} label={x} on={x === 'Other' ? other : !other && relation === x} onPress={() => { setOther(x === 'Other'); setRelation(x === 'Other' ? '' : x); }} />)}</Chips>
        {other ? <Field label="Relation" value={relation} onChangeText={setRelation} maxLength={40} placeholder="For example, neighbour" /> : null}
        {tried && bad.relation ? <Problem>{bad.relation}</Problem> : null}
      </View>
      <Field label="Relative’s email address" value={rEmail} onChangeText={setREmail} placeholder="name@example.com" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="off" error={tried && bad.rEmail} />
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 16 }}><View style={{ flex: 1 }}><T size={17} weight={700}>Email after 3 days</T><T color={C.soft}>When nothing is ticked for 3 days in a row</T></View><Switch label="Email after 3 days without a tick" on={on} onPress={() => setOn(!on)} /></Card>
      {problem ? <Problem>{problem}</Problem> : null}
      <Button kind="main" label={busy ? 'Saving' : 'Save'} onPress={submit} />
      {note && !changed ? <T accessibilityLiveRegion="polite" weight={600} color={C.greenInk}>{note}</T> : null}
      {saved && !changed ? <Button label={after.busy ? 'One moment' : 'Send a test email now'} onPress={() => { setNote(null); after.run(async () => { await sendTest(); setNote(account!.stopped ? 'Sent to you' : `Sent to you and ${saved.relative.name}`); }); }} /> : null}
      <T color={C.soft}>A skipped dose does not count as a tick. The count needs this {Platform.OS === 'web' ? 'page' : 'app'} to be opened with internet now and then, so that your ticks reach the server. Please tell your relative that you chose them.</T>
      <T color={C.soft}>Signed in as {account!.email}</T>
      {after.problem ? <Problem>{after.problem}</Problem> : null}
      {sure ? (
        <><T size={17}>Delete your account? The emails stop, and your name and your relative’s details are deleted from the server. Your medicines stay here.</T><Button kind="main" label="Delete account" onPress={() => after.run(remove)} /><Button label="Keep it" onPress={() => setSure(false)} /></>
      ) : <><Button label="Sign out and stop the emails" onPress={() => after.run(signOut)} /><Button kind="quiet" label="Delete account" onPress={() => setSure(true)} /></>}
    </>
  );
}
