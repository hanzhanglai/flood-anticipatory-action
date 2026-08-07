import { getDecision } from "@/lib/approvalStore";
import { generateAuthorizationPdf } from "@/lib/pdf";

// Serves the authorization-letter PDF, generated ONLY from the frozen package.
export const runtime = "nodejs";

export async function GET(request: Request): Promise<Response> {
  const ref = new URL(request.url).searchParams.get("ref");
  if (!ref) return new Response("Missing ?ref=", { status: 400 });

  const decision = getDecision(ref);
  if (!decision) return new Response(`No decision for ${ref}`, { status: 404 });
  if (decision.status !== "approved") {
    return new Response(`Decision for ${ref} is ${decision.status}, not approved.`, {
      status: 409,
    });
  }

  const bytes = await generateAuthorizationPdf(decision);
  return new Response(bytes as BodyInit, {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `inline; filename="authorization-${ref}.pdf"`,
    },
  });
}
