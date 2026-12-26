import { useState } from "react";
import { useClerk } from "@clerk/react";
import { Link } from "wouter";
import { exportAccount, useDeleteAccount } from "@workspace/api-client-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { isDemoReadOnly } from "@/lib/demo";

const CONFIRM_WORD = "delete";
const homePath = import.meta.env.BASE_URL.replace(/\/$/, "") || "/";

function saveAsFile(data: unknown, name: string) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

function DownloadData() {
  const [busy, setBusy] = useState(false);

  const download = async () => {
    setBusy(true);
    try {
      const day = new Date().toISOString().slice(0, 10);
      saveAsFile(await exportAccount(), `careerradar-${day}.json`);
    } catch {
      toast.error("Could not prepare your data", {
        description: "Please try again in a moment.",
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button variant="outline" onClick={() => void download()} disabled={busy}>
      {busy ? "Preparing…" : "Download"}
    </Button>
  );
}

function DeleteAccount() {
  const { signOut } = useClerk();
  const deleteAccount = useDeleteAccount();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const confirmed = typed.trim().toLowerCase() === CONFIRM_WORD;

  const onDelete = () =>
    deleteAccount.mutate(undefined, {
      onSuccess: () => void signOut({ redirectUrl: homePath }),
      onError: (err) => {
        if (isDemoReadOnly(err)) return setOpen(false);
        toast.error("Your account was not fully deleted", {
          description: "Please try again. Trying twice does no harm.",
        });
      },
    });
  // Until the sign-out has left the page, the button must not work twice.
  const busy = deleteAccount.isPending || deleteAccount.isSuccess;

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        setOpen(next);
        setTyped("");
      }}
    >
      <AlertDialogTrigger asChild>
        <Button variant="outline" className="text-destructive">
          Delete account
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent className="w-[calc(100%-2rem)] rounded-lg">
        <AlertDialogHeader>
          <AlertDialogTitle>Delete your account?</AlertDialogTitle>
          <AlertDialogDescription>
            Your profile, applications, notes, bookmarks and settings are
            deleted at once, with your sign-in. This cannot be undone, so
            download your data first if you may want it.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (confirmed && !busy) onDelete();
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="confirm-delete">
              Type “{CONFIRM_WORD}” to confirm
            </Label>
            <Input
              id="confirm-delete"
              autoComplete="off"
              autoCapitalize="none"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel type="button" disabled={busy}>
              Keep my account
            </AlertDialogCancel>
            <Button
              type="submit"
              variant="destructive"
              disabled={!confirmed || busy}
            >
              {busy ? "Deleting…" : "Delete everything"}
            </Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}

const ROW =
  "flex flex-col items-start justify-between gap-3 rounded-lg border p-4 sm:flex-row sm:items-center";

/** A student's own copy of what CareerRadar holds, and the way out. */
export function YourDataCard() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Your data</CardTitle>
        <CardDescription>
          What is stored and who sees it is on the{" "}
          <Link
            href="/privacy"
            className="text-foreground underline underline-offset-4"
          >
            privacy page
          </Link>
          .
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className={ROW}>
          <div className="space-y-1">
            <p className="text-base font-medium leading-none">
              Download your data
            </p>
            <p className="text-sm text-muted-foreground">
              Everything CareerRadar holds about you, in one JSON file.
            </p>
          </div>
          <DownloadData />
        </div>
        <div className={ROW}>
          <div className="space-y-1">
            <p className="text-base font-medium leading-none">
              Delete your account
            </p>
            <p className="text-sm text-muted-foreground">
              Removes all of it, and your sign-in, for good.
            </p>
          </div>
          <DeleteAccount />
        </div>
      </CardContent>
    </Card>
  );
}
