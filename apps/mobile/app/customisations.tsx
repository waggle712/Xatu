import { RequestList } from '../src/features/customise/RequestList';

/** The buyer's custom orders: products made the way they asked. */
export default function MyCustomisations() {
  return <RequestList side="buyer" />;
}
