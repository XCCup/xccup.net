# xccup.net backend

## Project setup

- Install pnpm globally `npm install -g pnpm`
- Run `docker build .` 
    - This will create the server image and execute `pnpm install` within this image
    - node_modules folder will be linked between Image and Workspace


### What's the matter with the Sharp dependency?

Sharp is a high performance dependency for image compression which uses kernel functions.
The sharp dependency comes with precompiled binaries for different platforms and architectures.
During the build process of the docker image the sharp dependency will be installed according to the alpine linux version (platform=linuxmusl).
This platform can differ from the project environment platform. It's important that sharp will be installed to the project with the same binaries as in the docker container.

See also:
https://sharp.pixelplumbing.com/install

## StartUp

#### Dev Server:

```
docker compose up
```

## Before first StartUp

#### Define ENV Vars

You need to create a .env File in the root folder. There is a .env-sample which you can copy and rename for this purpose. To create proper JWT Tokens you can run `./helper/create-jwt-token.js` and copy the output into your .env-File.

## After setup

#### Config backup

Set `DB_USERNAME`, `DB_NAME`, `DB_PASSWORD` and `PROJECT_FOLDER` in the backup job's environment (or configure defaults on the backup host). Keep credentials out of Git. The project folder must contain `data/` and an existing `backups/` directory. Configure cron to execute `backup.sh` daily with the intended environment.

The script stages and validates both archives before replacing the existing weekday SQL dump and data archive. Failed dump/archive generation leaves the previous backups intact; each final replacement is atomic. The new archives are readable only by the backup user. The archive checks are not a restore test: regularly restore a backup to an isolated database with SQL errors treated as fatal.

Run the synthetic backup regression test without Docker or production data:

```bash
bash server/test/backup.test.sh # from the repository root
```

## HowTo

#### Run tests

##### All tests

```
docker compose run --rm npm run test
```

##### A single tests

```
docker compose run --rm npm run test test/LocationFinder.test.js
```

#### Connect PgAdmin to Postgres:

- Lookup credentials in .env
- Add New Server -> Connection -> Hostname: <<name_of_ab_container>> Port: 5432
- Tables can be via: Databases -> xccup_db -> Schemas -> public -> Tables

#### Set column width in PgAdmin

File -> Preferences -> Query Tool -> Results grid -> "Do as you like"

#### Compile the OLC Binary

Contrary to what the name indicates we are using `olc2002.c` and not `olc2002_xccup.c`

```
gcc olc2002.c -o olc_lnx -lm
```
