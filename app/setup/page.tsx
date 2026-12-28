import type { Metadata } from "next";
import { saveShortcutLink } from "@/app/actions";
import { ActionForm, AutoRefresh, CopyText } from "@/components/client";
import { Shell } from "@/components/shell";
import { requireUser } from "@/lib/auth";
import { getSetting, siteUrl } from "@/lib/data";
import { ago } from "@/lib/format";

export const metadata: Metadata = { title: "My sync" };

export default async function SetupPage() {
  const me = await requireUser();
  const [shortcut, site] = await Promise.all([getSetting("shortcut_url"), siteUrl()]);
  return (
    <Shell>
      <AutoRefresh />
      <div>
        <h1>My sync</h1>
        <p style={{ margin: 0 }}>{me.last_sync ? <span className="good">✓ Connected, {ago(me.last_sync)}</span> : <span className="muted">Not connected yet. Do this on your iPhone.</span>}</p>
      </div>
      <section className="panel">
        <h2>Your sync code</h2>
        <p>This tells the app whose steps are arriving. Don’t share it.</p>
        <CopyText text={me.sync_code} />
      </section>

      {shortcut ? (
        <section className="panel">
          <h2>Add the Shortcut</h2>
          <ol className="steps">
            <li>In iPhone Settings, go to <b>Apps</b>, <b>Shortcuts</b>, <b>Advanced</b>, and turn on <b>Allow Sharing Large Amounts of Data</b>.</li>
            <li>Copy your sync code above.</li>
            <li><a href={shortcut}>Get the Shortcut</a>, and paste your code when it asks.</li>
            <li>Open the Shortcuts app and tap it once. Allow access to Steps, and choose <b>Always Allow</b> for this site. You should get a message with today’s steps.</li>
          </ol>
        </section>
      ) : !me.is_owner && (
        <section className="panel">
          <h2>The Shortcut isn’t ready yet</h2>
          <p>The person who runs your group still needs to add it. Check back here soon, or build your own with the steps below.</p>
        </section>
      )}

      {(me.is_owner || !shortcut) && (
        <section className="panel">
          <details open={me.is_owner && !shortcut}>
            <summary>Build the Shortcut{me.is_owner && " (once, for the whole group)"}</summary>
            <p>In the Shortcuts app tap <b>+</b>, name it <b>8K Club</b>, and add these actions in order:</p>
            <ol className="steps">
              <li><b>Text</b>: paste your sync code.</li>
              <li><b>Find Health Samples</b>, set to:
                <ul>
                  <li>Type is <b>Steps</b></li>
                  <li>Start Date is in the last <b>7 days</b></li>
                  <li>Group By: <b>None</b></li>
                </ul>
              </li>
              <li><b>Get Contents of URL</b>:
                <CopyText text={`${site}/api/sync`} />
                <ul>
                  <li>Method: <b>POST</b></li>
                  <li>Request Body: <b>JSON</b>, with five Text fields</li>
                  <li><code>code</code>: the first Text action</li>
                  <li><code>starts</code>: <b>Health Samples</b>, then tap it and choose <b>Start Date</b>, Date Format <b>ISO 8601</b>, with the time included</li>
                  <li><code>ends</code>: the same, with <b>End Date</b></li>
                  <li><code>values</code>: Health Samples, <b>Value</b></li>
                  <li><code>sources</code>: Health Samples, <b>Source</b></li>
                </ul>
              </li>
              <li><b>Show Notification</b>, showing Contents of URL.</li>
            </ol>
            <p style={{ marginTop: ".75rem" }}>Run it once. If something is off, the message says what to fix.</p>
          </details>
        </section>
      )}

      {me.is_owner && (
        <section className="panel">
          <h2>Share it with the group</h2>
          <ol className="steps">
            <li>In the Shortcut’s details, open <b>Setup</b> and tap <b>Add New Question</b>. Pick the first Text action and ask “What’s your sync code?” Clear the default answer. Apple blanks this field when you share, so your own code stays private.</li>
            <li>Share the Shortcut with <b>Copy iCloud Link</b>, and paste the link here.</li>
          </ol>
          <div style={{ marginTop: "1rem" }}>
            <ActionForm action={saveShortcutLink} submit="Save link" savedText="Saved. Everyone now sees it on their My sync page." fields={[
              { name: "url", label: "Shortcut link", type: "url", required: true, placeholder: "https://www.icloud.com/shortcuts/…", defaultValue: shortcut ?? "" },
            ]} />
          </div>
        </section>
      )}

      <section className="panel">
        <h2>Make it automatic</h2>
        <p>Your iPhone locks Health data while its screen is locked, so use a moment when you’re on your phone.</p>
        <ol className="steps">
          <li>In Shortcuts, open <b>Automation</b> and tap <b>+</b>.</li>
          <li>Choose <b>App</b>, pick one you open every day, and keep <b>Is Opened</b> on.</li>
          <li>Choose <b>Run Immediately</b>, tap Next, and pick the 8K Club Shortcut. If your iPhone shows a “When … is Opened” box instead, search for <b>Run Shortcut</b>, add it, and pick 8K Club there.</li>
          <li>Optional: add a second one with <b>Time of Day</b>, at a time you’re usually on your phone in the evening.</li>
        </ol>
        <p className="muted small" style={{ marginTop: ".75rem" }}>Missed a day? The next sync sends the past week again and fills it in. If you wear an Apple Watch and carry your iPhone, steps they both recorded count once.</p>
      </section>
    </Shell>
  );
}
