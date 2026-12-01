alter table public.ai_practice_scores
  drop constraint if exists ai_practice_scores_points_check;

alter table public.ai_practice_scores
  add constraint ai_practice_scores_points_check
  check (points in (0, 5, 10, 25));
