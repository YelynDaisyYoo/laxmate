-- 0008: 장소를 카카오 로컬 API 이용 규정에 맞게 저장한다.
--
-- 카카오는 로컬 API 응답(주소, 좌표, 장소 이름 등)을 서버에 저장해 다시 쓰는 것을 허용하지 않는다.
-- 장소 ID와 사용자가 직접 입력한 값은 저장할 수 있고, 주소·좌표가 필요할 때마다 다시 호출한다.
-- 그래서 places 에는 아래 세 가지만 남긴다.
--   * name            팀이 직접 적은 장소 이름 (예: 외대 대운동장)
--   * kakao_place_id  고른 장소의 카카오 장소 ID (카카오맵 장소 페이지 링크에도 씀)
--   * search_query    사용자가 입력한 검색어 (주소를 다시 불러올 때 이 검색어로 다시 검색함)
--
-- 0004 직후 상태, 이전 버전 0008(도로명주소)을 실행한 상태, 이 파일을 이미 실행한 상태
-- 어디서 실행해도 같은 결과가 된다. 카카오에서 받은 주소·좌표 열은 지운다.

begin;

alter table places
  drop column if exists road_address,
  drop column if exists jibun_address,
  drop column if exists lat,
  drop column if exists lng,
  drop column if exists bd_mgt_sn,
  drop column if exists zip_code;

alter table places drop constraint if exists places_lat_lng_together;

alter table places
  add column if not exists kakao_place_id text,
  add column if not exists search_query   text;

alter table places drop constraint if exists places_kakao_place_id_check;
alter table places drop constraint if exists places_kakao_place_id_format;
alter table places
  add constraint places_kakao_place_id_format check (kakao_place_id ~ '^[0-9]{1,20}$');

alter table places drop constraint if exists places_search_query_length;
alter table places
  add constraint places_search_query_length check (char_length(search_query) between 2 and 80);

-- 새로 저장하는 장소는 두 값이 모두 있어야 한다. 이전에 저장된 행은 검사하지 않는다(NOT VALID).
alter table places drop constraint if exists places_kakao_required;
alter table places
  add constraint places_kakao_required
  check (kakao_place_id is not null and search_query is not null) not valid;

comment on table places is
  '훈련 장소. 카카오 로컬 API 규정에 따라 장소 ID와 사용자가 입력한 값만 저장하고, 주소·좌표는 볼 때마다 다시 불러온다.';
comment on column places.name is '팀이 직접 적은 장소 이름 (카카오 응답의 장소 이름을 저장하지 않음)';
comment on column places.kakao_place_id is '카카오 장소 ID. 카카오맵 장소 페이지 https://place.map.kakao.com/<id>';
comment on column places.search_query is '사용자가 입력한 검색어. 주소를 다시 불러올 때 이 검색어로 검색해 같은 ID를 찾음';

commit;
