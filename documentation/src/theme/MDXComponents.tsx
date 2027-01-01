import MDXComponents from '@theme-original/MDXComponents';
import { Cards, Card } from '@site/src/components/Cards';
import Steps from '@site/src/components/Steps';
import TableScroll from '@site/src/components/TableScroll';

// Layout blocks every page may use without an import.
export default {
  ...MDXComponents,
  Cards,
  Card,
  Steps,
  table: TableScroll,
};
