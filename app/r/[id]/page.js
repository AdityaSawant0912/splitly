import SplitApp from "@/components/SplitApp";

export const metadata = { title: "Split · Splitly" };

export default async function Page({ params }) {
  const { id } = await params;
  return <SplitApp key={id} id={id} />;
}
