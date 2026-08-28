import { chatGPTSignInPath, getChatGPTUser } from "./chatgpt-auth";
import ConsciousLogApp, { KnowledgeChatbot } from "./conscious-log-app";

export const dynamic = "force-dynamic";

export default async function Home() {
  const user = await getChatGPTUser();

  if (!user) {
    return (
      <main className="workspace-access-gate">
        <section className="workspace-access-card" aria-labelledby="workspace-access-title">
          <span className="brand-mark" aria-hidden="true"><span /><span /><span /></span>
          <p>CONSCIOUS LOG WORKSPACE</p>
          <h1 id="workspace-access-title">Sign in to continue</h1>
          <p>Your private log and application modules are available only after an authorized ChatGPT sign-in.</p>
          <div>
            <a className="workspace-signin" href={chatGPTSignInPath("/")}>Sign in with ChatGPT</a>
            <a className="workspace-guide-link" href="/user-guide">Open the public User Guide</a>
          </div>
        </section>
        <KnowledgeChatbot publicOnly />
      </main>
    );
  }

  return (
    <ConsciousLogApp
      initialUser={{
        displayName: user.displayName,
        email: user.email,
        authenticated: true,
      }}
    />
  );
}
