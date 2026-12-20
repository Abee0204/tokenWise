import "server-only";
import { cache } from "react";
import { getPublicReport } from "./service";

// React shares the read within a page render, including generateMetadata.
export const readPublicReport = cache(getPublicReport);
