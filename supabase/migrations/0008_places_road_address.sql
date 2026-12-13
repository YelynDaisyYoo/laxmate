-- 0008: 장소 검색을 카카오 로컬 API에서 행정안전부 도로명주소 API로 바꾼다.
--
-- 바뀌는 점
--   * kakao_place_id 를 없애고 bd_mgt_sn(건물관리번호)과 zip_code(우편번호)를 둔다.
--   * 좌표(lat, lng)는 선택 값이 된다. 좌표제공 API 키가 없거나 응답이 없으면 비워 두고,
--     지도는 주소로 검색하는 링크로 연다.
--   * 장소 이름(name)은 팀이 부르는 이름이다. 주소는 계속 서버가 검색한 결과만 저장한다.
--
-- 0004 를 이미 실행한 DB(dev)와 아직 실행하지 않은 DB(prod) 모두 0004 → 0008 순서로 실행하면 된다.
-- 기존 행이 있으면 카카오 장소 ID만 사라지고 이름·주소·좌표는 그대로 남는다.

begin;

alter table places drop column if exists kakao_place_id;

alter table places
  add column if not exists bd_mgt_sn text check (bd_mgt_sn ~ '^[0-9]{10,30}$'),
  add column if not exists zip_code  text check (zip_code ~ '^[0-9]{5}$');

alter table places
  alter column lat drop not null,
  alter column lng drop not null;

alter table places drop constraint if exists places_lat_lng_together;
alter table places
  add constraint places_lat_lng_together check ((lat is null) = (lng is null));

comment on table places is
  '훈련 장소. 주소는 행정안전부 도로명주소 API 검색 결과에서 고른 값만 저장한다(서버가 다시 검색해 확인).';
comment on column places.name is '팀이 부르는 장소 이름 (예: 외대 대운동장)';
comment on column places.bd_mgt_sn is '건물관리번호 (도로명주소 API의 bdMgtSn)';
comment on column places.lat is 'WGS84 위도. 좌표제공 API 결과를 변환한 값, 없으면 null';

commit;
