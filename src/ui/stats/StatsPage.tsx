/** The open career's statistics. */
import { Page } from "../career/career-parts";
import { useCareer } from "../career/context";
import { CareerStats } from "./CareerStats";

export function StatsPage() {
  const { career } = useCareer();
  return <Page title="Your stats" note={`${career.me.name}'s career in numbers.`}><CareerStats career={career} /></Page>;
}
