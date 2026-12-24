"use client";

import { useState, useTransition } from "react";
import { EllipsisIcon, Trash2Icon, UndoIcon, UserCheckIcon } from "lucide-react";
import { deleteContact, revertToLead } from "@/app/(app)/actions";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ConvertDialog } from "./convert-button";
import { DeleteLeadDialog } from "./delete-lead-dialog";

/** "⋯" menu of the profile header: the less frequent, bigger actions. */
export function ProfileMenu({ contactId, name, customer, defaultProduct }: { contactId: string; name: string; customer: boolean; defaultProduct?: string }) {
  const [convert, setConvert] = useState(false);
  const [remove, setRemove] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon-sm" aria-label="Diğer işlemler" disabled={pending}>
            <EllipsisIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          {customer ? (
            <DropdownMenuItem
              onSelect={() => {
                if (confirm("Bu kişi Leadler listesine geri alınsın mı? Poliçeleri silinmez.")) start(() => revertToLead(contactId));
              }}
            >
              <UndoIcon />
              Lead&apos;e geri al
            </DropdownMenuItem>
          ) : (
            <>
              <DropdownMenuItem onSelect={() => setConvert(true)}>
                <UserCheckIcon />
                Müşteriye dönüştür
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => {
                  setErr(null);
                  setRemove(true);
                }}
              >
                <Trash2Icon />
                Lead&apos;i sil
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {convert && <ConvertDialog contactId={contactId} name={name} defaultProduct={defaultProduct} onClose={() => setConvert(false)} />}
      {remove && (
        <DeleteLeadDialog
          name={name}
          person
          pending={pending}
          error={err}
          onCancel={() => setRemove(false)}
          onConfirm={() => {
            setErr(null);
            start(async () => {
              const res = await deleteContact(contactId); // redirects to /leadler when it worked
              if (res?.error) setErr(res.error);
            });
          }}
        />
      )}
    </>
  );
}
