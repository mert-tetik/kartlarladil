"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { LearnedReviewIntroDialog } from "@/app/components/learned-review-intro-dialog";

export default function LearnedReviewIntroPreviewPage() {
  const [open, setOpen] = useState(true);
  const [instance, setInstance] = useState(0);

  function replay() {
    setInstance((current) => current + 1);
    setOpen(true);
  }

  return (
    <section className="fixed inset-0 bg-background" data-learn-page>
      <div className="fixed inset-0 z-30 flex items-center justify-center bg-background p-4 sm:p-6">
        {!open ? (
          <Button onClick={replay}>Menüyü tekrar göster</Button>
        ) : null}
      </div>

      <LearnedReviewIntroDialog
        key={instance}
        open={open}
        onClose={() => setOpen(false)}
        onStart={() => setOpen(false)}
      />
    </section>
  );
}
