import { getIdentity, requireIdentity, requireTeamRole } from "../../cursor/identity";

export async function getViewerFromHeaders(headersList: Headers) {
  return getIdentity(headersList);
}

export async function requireViewer(request: Request) {
  return requireIdentity(request);
}

export async function requireOperator(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;

  if (identity.kind === "key") {
    return Response.json(
      { error: "API keys cannot perform operator mutations" },
      { status: 403, headers: { "cache-control": "private, no-store" } },
    );
  }

  if (identity.appVisibility === "team") {
    const admin = requireTeamRole(identity, ["admin"]);
    if (admin instanceof Response) return admin;
    return admin;
  }

  if (identity.appVisibility === "private") {
    return identity;
  }

  return Response.json(
    { error: "Operator actions require private or team visibility" },
    { status: 403, headers: { "cache-control": "private, no-store" } },
  );
}
