import { useLanguage } from "../lib/i18n";
import { TranslatedText } from "../components/translated-text";
import { useSession } from "../lib/session";
import { Empty, PageHeader } from "../components/common";
import { JobStatus } from "../components/job-status";
export function Jobs() {
  const { t } = useLanguage();

  const { jobs } = useSession();
  return (
    <div className="page narrow-page">
      <PageHeader
        title={t("Background tasks")}
        subtitle="Accepted work, with an honest status."
      />
      <p className="muted">
        <TranslatedText
          text={
            "Tasks submitted in this session. They remain on the server after you sign out; this temporary list is cleared."
          }
        />
      </p>
      {jobs.length ? (
        jobs.map((id) => <JobStatus key={id} id={id} />)
      ) : (
        <Empty />
      )}
    </div>
  );
}
