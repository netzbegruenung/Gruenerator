import { NewContentMenu } from '../components/NewContentMenu';
import RecentlyCreatedSection from '../components/RecentlyCreatedSection';

/** „Zuletzt" with its „Neu erstellen" menu: one chunk, both pull in Office and the image studio. */
const Recents = () => <RecentlyCreatedSection headerAction={<NewContentMenu />} />;

export default Recents;
