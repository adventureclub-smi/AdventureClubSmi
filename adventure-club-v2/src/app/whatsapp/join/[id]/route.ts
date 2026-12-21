import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isValidJoinToken } from "@/lib/whatsapp-join";

// Where the invite email's "Join WhatsApp Group" button lands.
//
// GET only shows a tiny page; it changes nothing. Email virus scanners
// (e.g. Microsoft's, on college accounts) open every link in an email
// before the student does, so a GET that ticked "In group" would tick
// people who never tapped. The page's script POSTs back here (scanners
// don't run it, phones do), which ticks the person in and opens the group.

type Ctx = { params: Promise<{ id: string }> };

const isObjectId = (id: string) => /^[a-f0-9]{24}$/i.test(id);

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string
  );
}

function page(title: string, body: string, status = 200) {
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(title)}</title>
<style>
  body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0d0d0d;color:#f5f5f5;font:16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;padding:24px;box-sizing:border-box}
  main{max-width:360px;text-align:center}
  h1{font-size:20px;margin:0 0 8px}
  p{color:#a3a3a3;margin:0 0 20px}
  a.btn{display:inline-block;background:#25d366;color:#0d0d0d;font-weight:700;text-decoration:none;padding:14px 22px;border-radius:12px}
</style></head><body><main>${body}</main></body></html>`;
  return new NextResponse(html, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

async function findRegistration(id: string) {
  if (!isObjectId(id)) return null;
  return prisma.registration.findUnique({
    where: { id },
    select: { id: true, trek: { select: { title: true, whatsappGroupLink: true } } },
  });
}

const safeLink = (link: string | null | undefined) =>
  link && /^https:\/\/(chat\.whatsapp\.com|wa\.me|(www\.)?whatsapp\.com)\//i.test(link) ? link : null;

export async function GET(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const token = req.nextUrl.searchParams.get("t");

  if (!isValidJoinToken(id, token)) {
    return page("Link not valid", `<h1>This link isn't valid</h1><p>Please use the button in your latest invite email, or ask the club for a new one.</p>`, 404);
  }

  const registration = await findRegistration(id);
  const link = safeLink(registration?.trek.whatsappGroupLink);

  if (!registration || !link) {
    return page("Group link not ready", `<h1>Group link not ready</h1><p>The WhatsApp group link isn't set up yet. The club will send it again soon.</p>`, 404);
  }

  const safe = escapeHtml(link);
  return page(
    `Join the WhatsApp group`,
    `<h1>${escapeHtml(registration.trek.title)}</h1>
     <p id="msg">Opening the WhatsApp group…</p>
     <a class="btn" id="go" href="${safe}">Open WhatsApp group</a>
     <script>
       (function () {
         var link = ${JSON.stringify(link).replace(/</g, "\\u003c")};
         var done = false;
         function go() { if (!done) { done = true; window.location.replace(link); } }
         fetch(window.location.pathname, {
           method: "POST",
           headers: { "Content-Type": "application/json" },
           body: JSON.stringify({ t: ${JSON.stringify(token)} }),
           keepalive: true
         }).catch(function () {}).finally(go);
         setTimeout(go, 2500);
       })();
     </script>`
  );
}

export async function POST(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));

  if (!isValidJoinToken(id, typeof body?.t === "string" ? body.t : null)) {
    return NextResponse.json({ message: "Invalid link." }, { status: 404 });
  }

  const registration = await findRegistration(id);
  if (!registration) {
    return NextResponse.json({ message: "Not found." }, { status: 404 });
  }

  await prisma.registration.update({
    where: { id },
    data: { whatsappGroupJoined: true, whatsappLinkClickedAt: new Date() },
  });

  return NextResponse.json({ ok: true });
}
