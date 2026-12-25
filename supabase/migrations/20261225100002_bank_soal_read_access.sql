-- Hak baca saja untuk server game atas bank soal AyoASN. Tidak mengubah isi maupun hak role lain.
grant usage on schema public to game_server;
grant select (id, subtest, body, image_url, explanation, is_active) on public.questions to game_server;
grant select (question_id, label, body, image_url, is_correct) on public.question_options to game_server;
grant select (package_id, question_id) on public.package_questions to game_server;
grant select (id, is_premium, price, is_published, is_event) on public.packages to game_server;

create policy "game_server: baca" on public.questions         for select to game_server using (true);
create policy "game_server: baca" on public.question_options  for select to game_server using (true);
create policy "game_server: baca" on public.package_questions for select to game_server using (true);
create policy "game_server: baca" on public.packages          for select to game_server using (true);
