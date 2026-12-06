import { Suspense } from "react";
import TripEditor from "./TripEditor";

export default function Page() {
  return (
    <Suspense fallback={<div className="min-h-dvh" />}>
      <TripEditor />
    </Suspense>
  );
}
