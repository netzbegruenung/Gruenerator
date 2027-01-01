-- Der Social-Media-Friend heißt Soli. Der Titel steht als Kopie im Thread und
-- von dort in Benachrichtigungen und Mails; ein selbst vergebener Name bleibt.
UPDATE chat_threads
SET title = 'Soli'
WHERE friend_id = 'social' AND title = 'Social Media';
